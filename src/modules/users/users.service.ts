import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { AuditAction, AuditEntity, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { User, UserDocument, Vehicle } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';

export interface TelegramProfile {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export type InviteFailReason = 'not_found' | 'expired' | 'already_registered' | 'phone_mismatch';

export type AcceptInviteResult = { ok: true; user: UserDocument } | { ok: false; reason: InviteFailReason };

export const INVITE_PREFIX = 'inv_';

export function telegramFullName(p: TelegramProfile): string {
  return [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || `ID ${p.id}`;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly model: Model<User>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    private readonly audit: AuditService,
  ) {}

  findByTelegramId(telegramId: number) {
    return this.model.findOne({ telegramId });
  }

  findById(id: Types.ObjectId | string) {
    return this.model.findById(id);
  }

  /** .env dagi ADMIN_TELEGRAM_ID foydalanuvchisini admin qilib qo'yadi */
  async ensureAdmin(telegramId: number): Promise<void> {
    const existing = await this.model.findOne({ telegramId });
    if (!existing) {
      const admin = await this.model.create({ telegramId, fullName: 'Admin', role: Role.Admin });
      await this.audit.log({
        entity: AuditEntity.User,
        entityId: admin._id,
        action: AuditAction.Create,
        after: admin,
      });
      this.logger.log(`Admin yaratildi (telegramId=${telegramId})`);
      return;
    }
    if (existing.role !== Role.Admin || !existing.isActive) {
      const before = existing.toObject();
      existing.role = Role.Admin;
      existing.isActive = true;
      await existing.save();
      await this.audit.log({
        entity: AuditEntity.User,
        entityId: existing._id,
        action: AuditAction.Update,
        before,
        after: existing,
      });
      this.logger.warn(`telegramId=${telegramId} admin qilib qo'yildi`);
    }
  }

  /** Telegram'dagi username o'zgargan bo'lsa yangilaydi; adminning ismini birinchi kirishda oladi */
  async syncProfile(user: UserDocument, profile: TelegramProfile): Promise<void> {
    const username = profile.username ?? null;
    let changed = false;
    if (user.username !== username) {
      user.username = username;
      changed = true;
    }
    if (user.role === Role.Admin && user.fullName === 'Admin') {
      user.fullName = telegramFullName(profile);
      changed = true;
    }
    if (changed) await user.save();
  }

  /** Yangi bir martalik invite token yaratadi (eski token bekor bo'ladi) */
  async issueInviteToken(userId: Types.ObjectId, ttlDays: number): Promise<string> {
    const token = randomBytes(12).toString('base64url');
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    await this.model.updateOne(
      { _id: userId },
      { $set: { inviteToken: token, inviteExpiresAt: expiresAt } },
    );
    return token;
  }

  /**
   * Havolani tekshiradi (bog'lamaydi): token bormi, muddati o'tmaganmi,
   * bu Telegram akkaunt allaqachon ro'yxatdami.
   */
  async checkInvite(token: string, telegramId: number): Promise<AcceptInviteResult> {
    if (await this.model.exists({ telegramId })) return { ok: false, reason: 'already_registered' };
    const pending = await this.model.findOne({ inviteToken: token, role: Role.Employee });
    if (!pending || pending.telegramId !== null || !pending.isActive) {
      return { ok: false, reason: 'not_found' };
    }
    if (!pending.inviteExpiresAt || pending.inviteExpiresAt.getTime() < Date.now()) {
      return { ok: false, reason: 'expired' };
    }
    return { ok: true, user: pending };
  }

  /**
   * Xodim havolani bosdi, o'z kontaktini yubordi va ismini kiritdi.
   * Telefon admin kiritgan raqamga mos kelishi SHART — aks holda havola boshqa
   * odamga yuborilgan bo'ladi va bog'lanmaydi.
   */
  async acceptInvite(
    token: string,
    profile: TelegramProfile,
    input: { phone: string; fullName: string },
  ): Promise<AcceptInviteResult> {
    const check = await this.checkInvite(token, profile.id);
    if (!check.ok) return check;
    const pending = check.user;
    if (!pending.phone || pending.phone !== input.phone) return { ok: false, reason: 'phone_mismatch' };

    // atomik: bir vaqtda ikki kishi bossa ham faqat bittasi bog'lanadi
    const user = await this.model.findOneAndUpdate(
      { _id: pending._id, inviteToken: token, telegramId: null, phone: input.phone },
      {
        $set: {
          telegramId: profile.id,
          username: profile.username ?? null,
          fullName: input.fullName,
          inviteToken: null,
          inviteExpiresAt: null,
        },
      },
      { new: true },
    );
    if (!user) return { ok: false, reason: 'not_found' };

    await this.audit.log({
      entity: AuditEntity.User,
      entityId: user._id,
      action: AuditAction.Update,
      before: { telegramId: null, fullName: pending.fullName },
      after: { telegramId: profile.id, username: profile.username ?? null, fullName: input.fullName },
      userId: user._id,
    });
    return { ok: true, user };
  }

  listActiveAdmins() {
    return this.model.find({ role: Role.Admin, isActive: true, telegramId: { $ne: null } }).lean();
  }

  // ───────────── Xodimlar (admin boshqaradi) ─────────────

  /** Faollari birinchi, keyin ism bo'yicha */
  listEmployees() {
    return this.model.find({ role: Role.Employee }).sort({ isActive: -1, fullName: 1 }).lean();
  }

  async getEmployeeOrFail(id: Types.ObjectId | string) {
    const user = await this.model.findOne({ _id: oid(id), role: Role.Employee });
    if (!user) throw new DomainError('Xodim topilmadi.');
    return user;
  }

  /** Yangi xodim (Telegram hali bog'lanmagan). Mashina majburiy. */
  async createEmployee(
    input: { fullName: string; phone: string | null; defaultVehicleId: Types.ObjectId | string },
    actorId: Types.ObjectId | string,
  ) {
    await this.assertActiveVehicle(input.defaultVehicleId);
    const user = await this.model.create({
      fullName: input.fullName,
      phone: input.phone,
      role: Role.Employee,
      defaultVehicleId: oid(input.defaultVehicleId),
      createdBy: oid(actorId),
    });
    await this.audit.log({
      entity: AuditEntity.User,
      entityId: user._id,
      action: AuditAction.Create,
      after: user,
      userId: oid(actorId),
    });
    return user;
  }

  async updateEmployee(
    id: Types.ObjectId | string,
    patch: { fullName?: string; phone?: string | null },
    actorId: Types.ObjectId | string,
  ) {
    const user = await this.getEmployeeOrFail(id);
    const before = user.toObject();
    if (patch.fullName !== undefined) user.fullName = patch.fullName;
    if (patch.phone !== undefined) user.phone = patch.phone;
    await user.save();
    await this.logUpdate(user, before, actorId);
    return user;
  }

  async setDefaultVehicle(
    id: Types.ObjectId | string,
    vehicleId: Types.ObjectId | string,
    actorId: Types.ObjectId | string,
  ) {
    await this.assertActiveVehicle(vehicleId);
    const user = await this.getEmployeeOrFail(id);
    const before = user.toObject();
    user.defaultVehicleId = oid(vehicleId);
    await user.save();
    await this.logUpdate(user, before, actorId);
    return user;
  }

  async setEmployeeActive(
    id: Types.ObjectId | string,
    active: boolean,
    actorId: Types.ObjectId | string,
  ) {
    const user = await this.getEmployeeOrFail(id);
    if (user.isActive === active) return user;
    if (active && user.defaultVehicleId) {
      const vehicle = await this.vehicles.findById(user.defaultVehicleId).lean();
      if (!vehicle?.isActive) {
        throw new DomainError(
          "Xodimning doimiy mashinasi faol emas. Avval unga boshqa mashina biriktiring.",
        );
      }
    }
    const before = user.toObject();
    user.isActive = active;
    if (!active) {
      // ishlatilmagan taklif havolasi ham bekor bo'ladi
      user.inviteToken = null;
      user.inviteExpiresAt = null;
    }
    await user.save();
    await this.logUpdate(user, before, actorId);
    return user;
  }

  private async assertActiveVehicle(vehicleId: Types.ObjectId | string) {
    const vehicle = await this.vehicles.findById(vehicleId).lean();
    if (!vehicle || !vehicle.isActive) throw new DomainError('Mashina topilmadi yoki faol emas.');
  }

  private async logUpdate(
    user: UserDocument,
    before: unknown,
    actorId: Types.ObjectId | string,
  ) {
    await this.audit.log({
      entity: AuditEntity.User,
      entityId: user._id,
      action: AuditAction.Update,
      before,
      after: user,
      userId: oid(actorId),
    });
  }
}

function oid(id: Types.ObjectId | string): Types.ObjectId {
  return new Types.ObjectId(String(id));
}
