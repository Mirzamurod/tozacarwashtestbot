import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { addDays, diffDays, formatDateKey, todayKey } from '../../common/date.util';
import { AuditAction, AuditEntity, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { User, Vehicle, VehicleAssignment } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';

type Id = Types.ObjectId | string;
const oid = (id: Id) => new Types.ObjectId(String(id));

/** Vaqtinchalik o'tkazishning eng uzun muddati (kun) */
export const MAX_ASSIGNMENT_DAYS = 62;

export interface CrewMember {
  _id: Types.ObjectId;
  fullName: string;
  telegramId: number | null;
  /** true — shu kunga vaqtincha o'tkazilgan */
  temporary: boolean;
}

@Injectable()
export class AssignmentsService {
  constructor(
    @InjectModel(VehicleAssignment.name) private readonly model: Model<VehicleAssignment>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    private readonly audit: AuditService,
  ) {}

  findById(id: Id) {
    return this.model.findOne({ _id: oid(id), deletedAt: null }).lean();
  }

  /** Xodimni dateFrom..dateTo (ikkalasi ham kiradi) kunlari boshqa mashinaga o'tkazadi */
  async create(
    input: { employeeId: Id; vehicleId: Id; dateFrom: string; dateTo: string },
    actorId: Id,
  ) {
    const today = todayKey();
    if (input.dateFrom < today) throw new DomainError("O'tgan sanaga o'tkazib bo'lmaydi.");
    if (input.dateTo < input.dateFrom) {
      throw new DomainError("Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas.");
    }
    if (diffDays(input.dateFrom, input.dateTo) + 1 > MAX_ASSIGNMENT_DAYS) {
      throw new DomainError(
        `Vaqtinchalik o'tkazish ${MAX_ASSIGNMENT_DAYS} kundan oshmasligi kerak. ` +
          "Uzoq muddatga bo'lsa, doimiy mashinani o'zgartiring.",
      );
    }

    const employee = await this.users.findOne({ _id: oid(input.employeeId), role: Role.Employee });
    if (!employee || !employee.isActive) throw new DomainError('Xodim topilmadi yoki faol emas.');
    const vehicle = await this.vehicles.findById(input.vehicleId);
    if (!vehicle || !vehicle.isActive) throw new DomainError('Mashina topilmadi yoki faol emas.');
    if (employee.defaultVehicleId?.equals(vehicle._id)) {
      throw new DomainError('Bu xodimning doimiy mashinasi shu. Boshqa mashina tanlang.');
    }

    const overlap = await this.model
      .findOne({
        employeeId: employee._id,
        deletedAt: null,
        dateFrom: { $lte: input.dateTo },
        dateTo: { $gte: input.dateFrom },
      })
      .lean();
    if (overlap) {
      throw new DomainError(
        `Bu kunlarga allaqachon o'tkazish bor: ${formatDateKey(overlap.dateFrom)} – ${formatDateKey(overlap.dateTo)}.\n` +
          "Avval uni bekor qiling.",
      );
    }

    const doc = await this.model.create({
      employeeId: employee._id,
      vehicleId: vehicle._id,
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      createdBy: oid(actorId),
    });
    await this.audit.log({
      entity: AuditEntity.VehicleAssignment,
      entityId: doc._id,
      action: AuditAction.Create,
      after: doc,
      userId: oid(actorId),
    });
    return doc.toObject();
  }

  /** Hozir amalda bo'lgan va kelajakdagi o'tkazishlar */
  listCurrentAndUpcoming(employeeId: Id, today: string = todayKey()) {
    return this.model
      .find({ employeeId: oid(employeeId), deletedAt: null, dateTo: { $gte: today } })
      .sort({ dateFrom: 1 })
      .lean();
  }

  /** Bekor qilish (soft delete). O'tib ketganlari tarix sifatida qoladi. */
  async remove(id: Id, actorId: Id) {
    const doc = await this.model.findOne({ _id: oid(id), deletedAt: null });
    if (!doc) throw new DomainError("O'tkazish topilmadi yoki allaqachon bekor qilingan.");
    const today = todayKey();
    if (doc.dateTo < today) throw new DomainError("O'tib ketgan o'tkazishni bekor qilib bo'lmaydi.");

    const before = doc.toObject();
    if (doc.dateFrom < today) {
      // boshlangan bo'lsa — o'tgan kunlar tarixda qoladi, bugundan boshlab bekor
      doc.dateTo = addDays(today, -1);
      if (doc.dateTo < doc.dateFrom) doc.deletedAt = new Date();
    } else {
      doc.deletedAt = new Date();
    }
    await doc.save();
    await this.audit.log({
      entity: AuditEntity.VehicleAssignment,
      entityId: doc._id,
      action: doc.deletedAt ? AuditAction.Delete : AuditAction.Update,
      before,
      after: doc,
      userId: oid(actorId),
    });
    return doc.toObject();
  }

  /** Xodim shu kuni qaysi mashinada ishlaydi (vaqtinchalik → aks holda doimiy) */
  async vehicleIdForEmployeeOnDate(employeeId: Id, date: string): Promise<Types.ObjectId | null> {
    const asg = await this.model
      .findOne({
        employeeId: oid(employeeId),
        deletedAt: null,
        dateFrom: { $lte: date },
        dateTo: { $gte: date },
      })
      .lean();
    if (asg) return asg.vehicleId;
    const user = await this.users.findById(employeeId).select('defaultVehicleId').lean();
    return user?.defaultVehicleId ?? null;
  }

  /** Shu kuni shu mashinada ishlaydigan faol xodimlar (sukut bo'yicha faqat botga kirganlar) */
  async crewForVehicleOnDate(
    vehicleId: Id,
    date: string,
    opts: { includePending?: boolean } = {},
  ): Promise<CrewMember[]> {
    const vid = oid(vehicleId);
    const covering = await this.model
      .find({ deletedAt: null, dateFrom: { $lte: date }, dateTo: { $gte: date } })
      .select('employeeId vehicleId')
      .lean();
    const temporaryHere = new Set<string>();
    const temporaryElsewhere = new Set<string>();
    for (const a of covering) {
      (a.vehicleId.equals(vid) ? temporaryHere : temporaryElsewhere).add(String(a.employeeId));
    }

    const candidates = await this.users
      .find({
        role: Role.Employee,
        isActive: true,
        // taklifni qabul qilmagan (botga kirmagan) xodim ekipajga kirmaydi — ulush unga bo'linmaydi
        ...(opts.includePending ? {} : { telegramId: { $ne: null } }),
        $or: [
          { defaultVehicleId: vid },
          { _id: { $in: [...temporaryHere].map((id) => oid(id)) } },
        ],
      })
      .select('fullName telegramId defaultVehicleId')
      .sort({ fullName: 1 })
      .lean();

    return candidates
      .filter((u) => temporaryHere.has(String(u._id)) || !temporaryElsewhere.has(String(u._id)))
      .map((u) => ({
        _id: u._id,
        fullName: u.fullName,
        telegramId: u.telegramId,
        temporary: temporaryHere.has(String(u._id)),
      }));
  }
}

