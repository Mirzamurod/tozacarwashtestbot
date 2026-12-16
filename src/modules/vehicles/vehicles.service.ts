import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { todayKey } from '../../common/date.util';
import { AuditAction, AuditEntity, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { escapeRegex } from '../../common/text.util';
import { User, Vehicle, VehicleAssignment } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';

type Id = Types.ObjectId | string;

@Injectable()
export class VehiclesService {
  constructor(
    @InjectModel(Vehicle.name) private readonly model: Model<Vehicle>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(VehicleAssignment.name) private readonly assignments: Model<VehicleAssignment>,
    private readonly audit: AuditService,
  ) {}

  findById(id: Id) {
    return this.model.findById(id).lean();
  }

  async getOrFail(id: Id) {
    const v = await this.findById(id);
    if (!v) throw new DomainError('Mashina topilmadi.');
    return v;
  }

  /** Faollari birinchi, keyin nomi bo'yicha */
  listAll() {
    return this.model.find().sort({ isActive: -1, name: 1 }).lean();
  }

  listActive() {
    return this.model.find({ isActive: true }).sort({ name: 1 }).lean();
  }

  async isNameTaken(name: string, exceptId?: Id): Promise<boolean> {
    const filter: Record<string, unknown> = {
      name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
    };
    if (exceptId) filter._id = { $ne: new Types.ObjectId(String(exceptId)) };
    return !!(await this.model.exists(filter));
  }

  async create(input: { name: string; plateNumber: string | null }, actorId: Id) {
    if (await this.isNameTaken(input.name)) {
      throw new DomainError(`"${input.name}" nomli mashina allaqachon bor.`);
    }
    const doc = await this.model.create({
      name: input.name,
      plateNumber: input.plateNumber,
      createdBy: new Types.ObjectId(String(actorId)),
    });
    await this.audit.log({
      entity: AuditEntity.Vehicle,
      entityId: doc._id,
      action: AuditAction.Create,
      after: doc,
      userId: new Types.ObjectId(String(actorId)),
    });
    return doc.toObject();
  }

  async update(id: Id, patch: { name?: string; plateNumber?: string | null }, actorId: Id) {
    const doc = await this.model.findById(id);
    if (!doc) throw new DomainError('Mashina topilmadi.');
    if (patch.name !== undefined && (await this.isNameTaken(patch.name, id))) {
      throw new DomainError(`"${patch.name}" nomli mashina allaqachon bor.`);
    }
    const before = doc.toObject();
    if (patch.name !== undefined) doc.name = patch.name;
    if (patch.plateNumber !== undefined) doc.plateNumber = patch.plateNumber;
    await doc.save();
    await this.audit.log({
      entity: AuditEntity.Vehicle,
      entityId: doc._id,
      action: AuditAction.Update,
      before,
      after: doc,
      userId: new Types.ObjectId(String(actorId)),
    });
    return doc.toObject();
  }

  async setActive(id: Id, active: boolean, actorId: Id) {
    const doc = await this.model.findById(id);
    if (!doc) throw new DomainError('Mashina topilmadi.');
    if (doc.isActive === active) return doc.toObject();

    if (!active) {
      const employees = await this.users
        .find({ role: Role.Employee, isActive: true, defaultVehicleId: doc._id })
        .select('fullName')
        .lean();
      if (employees.length) {
        throw new DomainError(
          `Bu mashinaga biriktirilgan xodimlar bor: ${employees.map((e) => e.fullName).join(', ')}.\n` +
            "Avval ularni boshqa mashinaga o'tkazing yoki o'chiring.",
        );
      }
      const upcoming = await this.assignments.countDocuments({
        vehicleId: doc._id,
        deletedAt: null,
        dateTo: { $gte: todayKey() },
      });
      if (upcoming) {
        throw new DomainError(
          "Bu mashinaga rejalashtirilgan vaqtinchalik o'tkazishlar bor. Avval ularni bekor qiling.",
        );
      }
    }

    const before = doc.toObject();
    doc.isActive = active;
    await doc.save();
    await this.audit.log({
      entity: AuditEntity.Vehicle,
      entityId: doc._id,
      action: AuditAction.Update,
      before,
      after: doc,
      userId: new Types.ObjectId(String(actorId)),
    });
    return doc.toObject();
  }
}
