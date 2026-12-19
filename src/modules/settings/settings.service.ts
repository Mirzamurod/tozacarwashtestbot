import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditAction, AuditEntity } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { sortRules } from '../../common/pay-rule.util';
import { PayRule, Settings, SETTINGS_KEY } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';

export const DEFAULT_PAY_RULES: PayRule[] = [
  { maxPrice: 200_000, share: 80_000 },
  { maxPrice: null, share: 90_000 },
];

export type TimeSetting = 'reportReminderTime' | 'secondReminderTime' | 'adminDailySummaryTime';

@Injectable()
export class SettingsService {
  constructor(
    @InjectModel(Settings.name) private readonly model: Model<Settings>,
    private readonly audit: AuditService,
  ) {}

  /** Sozlamalar hujjati bo'lmasa yaratadi, borini o'zgartirmaydi */
  async ensureDefaults(): Promise<void> {
    await this.model.updateOne(
      { key: SETTINGS_KEY },
      { $setOnInsert: { key: SETTINGS_KEY, payRules: DEFAULT_PAY_RULES } },
      { upsert: true },
    );
  }

  async get(): Promise<Settings> {
    const doc = await this.model.findOne({ key: SETTINGS_KEY }).lean();
    if (!doc) {
      await this.ensureDefaults();
      return this.get();
    }
    return doc;
  }

  /**
   * Ulush qoidalari. Faqat YANGI kiritilgan mashinalarga ta'sir qiladi —
   * eski qatorlar o'z ulushini saqlab qoladi.
   */
  async setPayRules(rules: PayRule[], actorId: Types.ObjectId | string) {
    validatePayRules(rules);
    await this.update({ payRules: rules }, actorId, "Ulush qoidalari o'zgardi");
  }

  /** i-qoidani o'chiradi (tartiblangan ro'yxat bo'yicha). Oxirgi "qolgan hammasi" o'chirilmaydi. */
  async deletePayRule(i: number, actorId: Types.ObjectId | string) {
    const rules = sortRules((await this.get()).payRules);
    const rule = rules[i];
    if (!rule) throw new DomainError('Qoida topilmadi.');
    if (rule.maxPrice === null) throw new DomainError("Oxirgi qoidani o'chirib bo'lmaydi.");
    await this.setPayRules(
      rules.filter((_, k) => k !== i).map((r) => ({ maxPrice: r.maxPrice, share: r.share })),
      actorId,
    );
  }

  async setTime(key: TimeSetting, value: string | null, actorId: Types.ObjectId | string) {
    if (value !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new DomainError("Vaqt noto'g'ri.");
    await this.update({ [key]: value }, actorId, `${key}: ${value ?? "o'chirildi"}`);
  }

  private async update(patch: Partial<Settings>, actorId: Types.ObjectId | string, summary: string) {
    const doc = await this.model.findOne({ key: SETTINGS_KEY });
    if (!doc) throw new DomainError('Sozlamalar topilmadi.');
    const before = doc.toObject();
    doc.set(patch);
    await doc.save();
    await this.audit.log({
      entity: AuditEntity.Settings,
      entityId: doc._id,
      action: AuditAction.Update,
      before,
      after: doc,
      userId: new Types.ObjectId(String(actorId)),
      summary,
    });
  }
}

export function validatePayRules(rules: PayRule[]): void {
  if (!rules.length) throw new DomainError("Kamida bitta qoida bo'lishi kerak.");
  const last = rules[rules.length - 1];
  if (last.maxPrice !== null) throw new DomainError('Oxirgi qoida "qolgan hammasi" (*) bo\'lishi kerak.');
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!Number.isInteger(r.share) || r.share <= 0) throw new DomainError("Ulush summasi 0 dan katta bo'lishi kerak.");
    if (i < rules.length - 1) {
      if (r.maxPrice === null) throw new DomainError('"*" faqat oxirgi qatorda bo\'lishi mumkin.');
      const prev = i > 0 ? rules[i - 1].maxPrice! : 0;
      if (r.maxPrice <= prev) throw new DomainError("Narx chegaralari o'sib borishi kerak.");
    }
  }
}
