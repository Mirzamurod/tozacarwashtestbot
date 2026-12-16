import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { todayKey } from '../../common/date.util';
import {
  AuditAction,
  AuditEntity,
  CategoryKind,
  LedgerStatus,
  LedgerType,
  MoneyMethod,
  OpeningKind,
  PaidFrom,
  Role,
} from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney } from '../../common/money.util';
import { Category, LedgerEntry, LedgerEntryDocument, User } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';
import { Actor } from '../reports/reports.service';
import { AssignmentsService } from '../vehicles/assignments.service';
import { BalanceService, employeeOf, LedgerLike, Snapshot } from './balance.service';

type Id = Types.ObjectId | string;
const oid = (id: Id) => new Types.ObjectId(String(id));

export const MAX_AMOUNT = 1_000_000_000;

export const METHOD_LABEL: Record<MoneyMethod, string> = {
  [MoneyMethod.Cash]: 'naqd',
  [MoneyMethod.Card]: 'karta',
};

export const TYPE_LABEL: Record<LedgerType, string> = {
  [LedgerType.Handover]: 'Topshirdi (moyka puli)',
  [LedgerType.TipHandover]: 'Topshirdi (chivi)',
  [LedgerType.Income]: 'Kirim',
  [LedgerType.Expense]: 'Xarajat',
  [LedgerType.Advance]: 'Avans',
  [LedgerType.Salary]: 'Ish haqi',
  [LedgerType.TipPayout]: 'Chivi berildi',
  [LedgerType.Opening]: "Boshlang'ich qoldiq",
};

type NewEntry = Pick<LedgerEntry, 'type' | 'amount'> & Partial<LedgerEntry>;

@Injectable()
export class LedgerService {
  constructor(
    @InjectModel(LedgerEntry.name) private readonly model: Model<LedgerEntry>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Category.name) private readonly categories: Model<Category>,
    private readonly balances: BalanceService,
    private readonly assignments: AssignmentsService,
    private readonly audit: AuditService,
  ) {}

  // ─────────────────────────── O'qish ───────────────────────────

  findById(id: Id) {
    return this.model.findOne({ _id: oid(id), deletedAt: null }).lean();
  }

  /** Oxirgi yozuvlar (boshlang'ich qoldiqlarsiz) */
  list(opts: { employeeId?: Id; limit?: number; skip?: number } = {}) {
    const filter: Record<string, unknown> = { deletedAt: null, type: { $ne: LedgerType.Opening } };
    if (opts.employeeId) filter.employeeId = oid(opts.employeeId);
    return this.model
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(opts.skip ?? 0)
      .limit(opts.limit ?? 10)
      .lean();
  }

  count(opts: { employeeId?: Id } = {}) {
    const filter: Record<string, unknown> = { deletedAt: null, type: { $ne: LedgerType.Opening } };
    if (opts.employeeId) filter.employeeId = oid(opts.employeeId);
    return this.model.countDocuments(filter);
  }

  /** Tasdiqlanmagan topshirishlar, groupId bo'yicha */
  async pendingGroups() {
    const rows = await this.model
      .find({
        deletedAt: null,
        status: LedgerStatus.Pending,
        type: { $in: [LedgerType.Handover, LedgerType.TipHandover] },
      })
      .sort({ createdAt: 1 })
      .lean();
    const groups = new Map<string, { groupId: string; employeeId: Types.ObjectId; wash: number; tip: number; method: MoneyMethod; createdAt: Date }>();
    for (const r of rows) {
      const g = r.groupId ?? String(r._id);
      if (!groups.has(g)) {
        groups.set(g, { groupId: g, employeeId: r.employeeId!, wash: 0, tip: 0, method: r.method, createdAt: r.createdAt });
      }
      const x = groups.get(g)!;
      if (r.type === LedgerType.Handover) x.wash += r.amount;
      else x.tip += r.amount;
    }
    return [...groups.values()];
  }

  listOpenings() {
    return this.model.find({ deletedAt: null, type: LedgerType.Opening }).lean();
  }

  // ─────────────────────────── Xodim ───────────────────────────

  /**
   * Xodim adminga pul topshirdi (moyka puli va/yoki chivi).
   * Xodim yozsa — admin tasdiqlashi kerak; admin yozsa — darhol tasdiqlangan.
   */
  async handover(
    employeeId: Id,
    input: { wash: number; tip: number; method: MoneyMethod },
    actor: Actor,
  ): Promise<{ groupId: string; status: LedgerStatus }> {
    assertAmount(input.wash, true);
    assertAmount(input.tip, true);
    if (!input.wash && !input.tip) throw new DomainError('Summa kiritilmadi.');
    await this.assertEmployee(employeeId, actor.role === Role.Admin);

    const b = employeeOf(await this.balances.snapshot(), employeeId);
    const washAvail = b.hand - b.pendingWash;
    const tipAvail = b.tipInHand - b.pendingTip;
    if (input.wash > washAvail) {
      throw new DomainError(`Qo'lda faqat ${formatMoney(Math.max(0, washAvail))} moyka puli bor (tasdiqlanmaganlardan tashqari).`);
    }
    if (input.tip > tipAvail) {
      throw new DomainError(`Qo'lda faqat ${formatMoney(Math.max(0, tipAvail))} chivi bor.`);
    }

    const status = actor.role === Role.Admin ? LedgerStatus.Confirmed : LedgerStatus.Pending;
    const groupId = newGroupId();
    const base = { employeeId: oid(employeeId), method: input.method, status, groupId };
    const entries: NewEntry[] = [];
    if (input.wash) entries.push({ ...base, type: LedgerType.Handover, amount: input.wash });
    if (input.tip) entries.push({ ...base, type: LedgerType.TipHandover, amount: input.tip });
    await this.insert(entries, actor, { validate: false });
    return { groupId, status };
  }

  /** Admin topshirishni tasdiqlaydi yoki rad etadi */
  async decideHandover(groupId: string, approve: boolean, actor: Actor) {
    assertAdmin(actor);
    const entries = await this.model.find({ groupId, deletedAt: null });
    if (!entries.length) throw new DomainError('Topshirish topilmadi.');
    if (entries.every((e) => e.status !== LedgerStatus.Pending)) {
      const st = entries[0].status === LedgerStatus.Confirmed ? 'tasdiqlangan' : 'rad etilgan';
      throw new DomainError(`Bu topshirish allaqachon ${st}.`);
    }
    const res = await this.model.updateMany(
      { groupId, status: LedgerStatus.Pending, deletedAt: null },
      { $set: { status: approve ? LedgerStatus.Confirmed : LedgerStatus.Rejected, updatedBy: oid(actor.id) } },
    );
    if (!res.modifiedCount) throw new DomainError("Bu topshirish allaqachon ko'rib chiqilgan.");
    for (const e of entries) {
      await this.audit.log({
        entity: AuditEntity.Ledger,
        entityId: e._id,
        action: AuditAction.Update,
        before: { status: LedgerStatus.Pending },
        after: { status: approve ? LedgerStatus.Confirmed : LedgerStatus.Rejected },
        userId: oid(actor.id),
        summary: `${TYPE_LABEL[e.type]} ${formatMoney(e.amount)}: ${approve ? 'tasdiqlandi' : 'rad etildi'}`,
      });
    }
    return {
      employeeId: entries[0].employeeId!,
      method: entries[0].method,
      wash: entries.filter((e) => e.type === LedgerType.Handover).reduce((s, e) => s + e.amount, 0),
      tip: entries.filter((e) => e.type === LedgerType.TipHandover).reduce((s, e) => s + e.amount, 0),
    };
  }

  /** Xodim o'z qo'lidagi firma pulidan xarajat qildi (benzin va h.k.) */
  async employeeExpense(
    employeeId: Id,
    input: { categoryId: Id; amount: number; note: string | null },
    actor: Actor,
  ) {
    assertAmount(input.amount);
    await this.assertCategory(input.categoryId, CategoryKind.Expense);
    await this.assertEmployee(employeeId);
    const vehicleId = await this.assignments.vehicleIdForEmployeeOnDate(employeeId, todayKey());
    const [entry] = await this.insert(
      [
        {
          type: LedgerType.Expense,
          amount: input.amount,
          method: MoneyMethod.Cash,
          paidFrom: PaidFrom.EmployeeCash,
          employeeId: oid(employeeId),
          vehicleId,
          categoryId: oid(input.categoryId),
          note: input.note,
        },
      ],
      actor,
    );
    return entry;
  }

  // ─────────────────────────── Admin ───────────────────────────

  async income(input: { categoryId: Id; amount: number; method: MoneyMethod; note: string | null }, actor: Actor) {
    assertAdmin(actor);
    assertAmount(input.amount);
    await this.assertCategory(input.categoryId, CategoryKind.Income);
    const [e] = await this.insert(
      [{ type: LedgerType.Income, amount: input.amount, method: input.method, categoryId: oid(input.categoryId), note: input.note }],
      actor,
    );
    return e;
  }

  async expense(
    input: { categoryId: Id; amount: number; method: MoneyMethod; vehicleId: Id | null; note: string | null },
    actor: Actor,
  ) {
    assertAdmin(actor);
    assertAmount(input.amount);
    await this.assertCategory(input.categoryId, CategoryKind.Expense);
    const [e] = await this.insert(
      [
        {
          type: LedgerType.Expense,
          amount: input.amount,
          method: input.method,
          paidFrom: PaidFrom.Kassa,
          categoryId: oid(input.categoryId),
          vehicleId: input.vehicleId ? oid(input.vehicleId) : null,
          note: input.note,
        },
      ],
      actor,
    );
    return e;
  }

  async advance(employeeId: Id, input: { amount: number; method: MoneyMethod; note: string | null }, actor: Actor) {
    assertAdmin(actor);
    assertAmount(input.amount);
    await this.assertEmployee(employeeId);
    const [e] = await this.insert(
      [{ type: LedgerType.Advance, amount: input.amount, method: input.method, employeeId: oid(employeeId), note: input.note }],
      actor,
    );
    return e;
  }

  /** Ish haqi va/yoki admindagi chivini berish (bitta amal) */
  async payout(
    employeeId: Id,
    input: { salary: number; tip: number; method: MoneyMethod; note: string | null },
    actor: Actor,
  ) {
    assertAdmin(actor);
    assertAmount(input.salary, true);
    assertAmount(input.tip, true);
    if (!input.salary && !input.tip) throw new DomainError('Summa kiritilmadi.');
    await this.assertEmployee(employeeId, true);
    const groupId = newGroupId();
    const base = { employeeId: oid(employeeId), method: input.method, note: input.note, groupId };
    const entries: NewEntry[] = [];
    if (input.salary) entries.push({ ...base, type: LedgerType.Salary, amount: input.salary });
    if (input.tip) entries.push({ ...base, type: LedgerType.TipPayout, amount: input.tip });
    return this.insert(entries, actor);
  }

  /**
   * Boshlang'ich qoldiq (ixtiyoriy). Shu turdagi eski qiymat almashtiriladi; 0 — o'chiradi.
   * Kassa: method bo'yicha. Xodim: qo'lidagi pul / firma qarzi / admindagi chivi.
   */
  async setOpening(
    kind: OpeningKind,
    target: { employeeId?: Id | null; method?: MoneyMethod },
    amount: number,
    actor: Actor,
  ) {
    assertAdmin(actor);
    assertAmount(amount, true);
    if (kind !== OpeningKind.Kassa) {
      if (!target.employeeId) throw new DomainError('Xodim tanlanmagan.');
      await this.assertEmployee(target.employeeId, true);
    }
    const method = target.method ?? MoneyMethod.Cash;
    const filter = {
      type: LedgerType.Opening,
      openingKind: kind,
      deletedAt: null,
      employeeId: target.employeeId ? oid(target.employeeId) : null,
      ...(kind === OpeningKind.Kassa ? { method } : {}),
    };
    const old = await this.model.find(filter);
    for (const o of old) await this.softDelete(o, actor, `Boshlang'ich qoldiq almashtirildi (${formatMoney(o.amount)})`);
    if (!amount) return null;
    const [e] = await this.insert(
      [{ type: LedgerType.Opening, openingKind: kind, amount, method, employeeId: target.employeeId ? oid(target.employeeId) : null }],
      actor,
      { validate: false },
    );
    return e;
  }

  // ─────────────────────────── Tahrirlash ───────────────────────────

  async update(id: Id, patch: { amount?: number; note?: string | null }, actor: Actor) {
    assertAdmin(actor);
    const doc = await this.model.findOne({ _id: oid(id), deletedAt: null });
    if (!doc) throw new DomainError('Yozuv topilmadi.');
    if (patch.amount !== undefined) assertAmount(patch.amount);

    const after = { ...doc.toObject(), ...patch };
    if (patch.amount !== undefined && doc.type !== LedgerType.Opening) {
      await this.validate({ exclude: [doc._id], extra: [after] });
    }
    const before = doc.toObject();
    doc.set({ ...patch, updatedBy: oid(actor.id) });
    await doc.save();
    const changes: string[] = [];
    if (patch.amount !== undefined && patch.amount !== before.amount) {
      changes.push(`summa ${formatMoney(before.amount)} → ${formatMoney(patch.amount)}`);
    }
    if (patch.note !== undefined && patch.note !== before.note) changes.push('izoh');
    await this.audit.log({
      entity: AuditEntity.Ledger,
      entityId: doc._id,
      action: AuditAction.Update,
      before,
      after: doc,
      userId: oid(actor.id),
      summary: `${TYPE_LABEL[doc.type]}: ${changes.join(', ') || "o'zgarish yo'q"}`,
    });
    return doc.toObject();
  }

  async remove(id: Id, actor: Actor) {
    assertAdmin(actor);
    const doc = await this.model.findOne({ _id: oid(id), deletedAt: null });
    if (!doc) throw new DomainError("Yozuv topilmadi yoki allaqachon o'chirilgan.");
    if (doc.type !== LedgerType.Opening) await this.validate({ exclude: [doc._id] });
    await this.softDelete(doc, actor, `${TYPE_LABEL[doc.type]} ${formatMoney(doc.amount)} o'chirildi`);
    return doc.toObject();
  }

  // ─────────────────────────── Ichki ───────────────────────────

  /** Yozuvlarni simulyatsiyadan o'tkazib saqlaydi */
  private async insert(
    entries: NewEntry[],
    actor: Actor,
    opts: { validate?: boolean } = {},
  ): Promise<LedgerEntryDocument[]> {
    const date = todayKey();
    const docs = entries.map((e) => ({
      method: MoneyMethod.Cash,
      paidFrom: PaidFrom.Kassa,
      status: LedgerStatus.Confirmed,
      date,
      createdBy: oid(actor.id),
      ...e,
    }));
    if (opts.validate !== false) await this.validate({ extra: docs as LedgerLike[] });
    const created = await this.model.insertMany(docs);
    for (const c of created) {
      await this.audit.log({
        entity: AuditEntity.Ledger,
        entityId: c._id,
        action: AuditAction.Create,
        after: c,
        userId: oid(actor.id),
        summary: `${TYPE_LABEL[c.type]} ${formatMoney(c.amount)} (${METHOD_LABEL[c.method]})`,
      });
    }
    return created as unknown as LedgerEntryDocument[];
  }

  /**
   * Asosiy qoida: o'zgarishdan keyin
   *  - kassaning chivisiz qismi (har bir usulda),
   *  - xodim qo'lidagi pul,
   *  - xodimning admindagi chivisi
   * 0 dan pastga tushmasligi kerak (avval manfiy bo'lgan bo'lsa — battar bo'lmasligi kerak).
   */
  private async validate(adjust: { exclude?: Types.ObjectId[]; extra?: LedgerLike[] }) {
    const [before, after] = await Promise.all([this.balances.snapshot(), this.balances.snapshot(adjust)]);
    for (const k of ['cash', 'card'] as const) {
      if (after.chivisiz[k] < Math.min(0, before.chivisiz[k])) {
        const label = k === 'cash' ? 'naqd' : 'karta';
        const tip = before.chivi[k] ? `\nXodimlarning ${formatMoney(before.chivi[k])} chivisiga tegib bo'lmaydi.` : '';
        throw new DomainError(
          `Kassada yetarli pul yo'q (${label}).\nChivisiz ${label}: ${formatMoney(Math.max(0, before.chivisiz[k]))}.${tip}`,
        );
      }
    }
    for (const [id, a] of after.employees) {
      const b = employeeOf(before, id);
      if (a.hand < Math.min(0, b.hand)) {
        throw new DomainError(`${await this.name(id)} qo'lida yetarli pul yo'q (bor: ${formatMoney(Math.max(0, b.hand))}).`);
      }
      if (a.tipHeldTotal < Math.min(0, b.tipHeldTotal)) {
        throw new DomainError(
          `${await this.name(id)}ning admindagi chivisi yetarli emas (bor: ${formatMoney(Math.max(0, b.tipHeldTotal))}).`,
        );
      }
    }
  }

  private async softDelete(doc: LedgerEntryDocument, actor: Actor, summary: string) {
    const before = doc.toObject();
    doc.deletedAt = new Date();
    doc.updatedBy = oid(actor.id);
    await doc.save();
    await this.audit.log({
      entity: AuditEntity.Ledger,
      entityId: doc._id,
      action: AuditAction.Delete,
      before,
      after: doc,
      userId: oid(actor.id),
      summary,
    });
  }

  private async assertEmployee(id: Id, allowInactive = false) {
    const u = await this.users.findOne({ _id: oid(id), role: Role.Employee }).lean();
    if (!u || (!allowInactive && !u.isActive)) throw new DomainError('Xodim topilmadi yoki faol emas.');
    return u;
  }

  private async assertCategory(id: Id, kind: CategoryKind) {
    const c = await this.categories.findOne({ _id: oid(id), kind }).lean();
    if (!c) throw new DomainError('Kategoriya topilmadi.');
  }

  private async name(id: string) {
    return (await this.users.findById(id).select('fullName').lean())?.fullName ?? 'Xodim';
  }

  snapshot(): Promise<Snapshot> {
    return this.balances.snapshot();
  }
}

function assertAdmin(actor: Actor) {
  if (actor.role !== Role.Admin) throw new DomainError('Bu amal faqat admin uchun.');
}

function assertAmount(n: number, allowZero = false) {
  if (!Number.isInteger(n) || n < 0 || (!allowZero && n === 0) || n > MAX_AMOUNT) {
    throw new DomainError("Summa noto'g'ri.");
  }
}

function newGroupId(): string {
  return randomBytes(8).toString('hex');
}
