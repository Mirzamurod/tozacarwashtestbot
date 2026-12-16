import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, Model, Types } from 'mongoose';
import { addDays, now, todayKey } from '../../common/date.util';
import { AuditAction, AuditEntity, PaymentType, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney } from '../../common/money.util';
import { computeShare, splitEqual } from '../../common/pay-rule.util';
import { DailyReport, DailyReportDocument, ReportItem, Vehicle } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { AssignmentsService } from '../vehicles/assignments.service';
import {
  cashOf,
  ItemInput,
  ItemPayment,
  mainMethod,
  normalizeItem,
  PAYMENT_LABEL,
  ParsedItem,
  paymentsSummary,
  validateItem,
} from './report-parser';

export { PAYMENT_LABEL };

type Id = Types.ObjectId | string;
const oid = (id: Id) => new Types.ObjectId(String(id));

export interface Actor {
  id: string;
  role: Role;
}

/** Yarim tundan keyin shu soatgacha xodim kechagi hisobotni ham to'ldira/tahrirlay oladi */
export const REPORT_GRACE_HOUR = 5;

export type SplitMode =
  | { type: 'equal' }
  | { type: 'single'; employeeId: string }
  | { type: 'custom'; amounts: Array<{ employeeId: string; amount: number }> };

export interface MutationResult {
  report: DailyReportDocument;
  summary: string;
}

@Injectable()
export class ReportsService implements OnModuleInit {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @InjectModel(DailyReport.name) private readonly model: Model<DailyReport>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    private readonly assignments: AssignmentsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.migrateLegacyItems();
  }

  /**
   * Eski yozuvlar (bitta to'lov turi) → payments/cashAmount/tipInHand.
   * Idempotent: faqat payments maydoni yo'q qatorlarga tegadi.
   */
  private async migrateLegacyItems(): Promise<void> {
    const coll = this.model.collection;
    const docs = await coll
      .find({ items: { $elemMatch: { payments: { $exists: false } } } })
      .project({ items: 1 })
      .toArray();
    for (const d of docs) {
      const set: Record<string, unknown> = {};
      (d.items as Array<Record<string, unknown>>).forEach((it, i) => {
        if (it.payments !== undefined) return;
        const n = normalizeItem({
          carName: String(it.carName),
          tip: Number(it.tip ?? 0),
          washPrice: Number(it.washPrice),
          paymentType: (it.paymentType as PaymentType) ?? PaymentType.Cash,
        });
        set[`items.${i}.payments`] = n.payments;
        set[`items.${i}.cashAmount`] = cashOf(n.payments);
        set[`items.${i}.tipInHand`] = n.tipInHand;
      });
      await coll.updateOne({ _id: d._id }, { $set: set });
    }
    if (docs.length) this.logger.log(`Eski hisobot qatorlari yangilandi: ${docs.length} ta hisobot`);
  }

  // ─────────────────────────── O'qish ───────────────────────────

  findById(id: Id) {
    return this.model.findOne({ _id: oid(id), deletedAt: null });
  }

  async getOrFail(id: Id) {
    const r = await this.findById(id);
    if (!r) throw new DomainError('Hisobot topilmadi.');
    return r;
  }

  findByVehicleDate(vehicleId: Id, date: string) {
    return this.model.findOne({ vehicleId: oid(vehicleId), date, deletedAt: null });
  }

  listByDate(date: string) {
    return this.model.find({ date, deletedAt: null }).lean();
  }

  /** Mashinaning oxirgi hisobotlari (yangisi birinchi) */
  listByVehicle(vehicleId: Id, limit = 15) {
    return this.model
      .find({ vehicleId: oid(vehicleId), deletedAt: null, 'items.0': { $exists: true } })
      .sort({ date: -1 })
      .limit(limit)
      .lean();
  }

  /**
   * 📋 Hisobotlar filtri: davrdagi (bo'sh bo'lmagan) hisobotlar, ixtiyoriy mashina va xodim bo'yicha.
   * Xodim — ekipajda bo'lgan yoki biror qatordan ulush olgan hisobotlar.
   */
  listFiltered(q: { from: string; to: string; vehicleId?: string | null; employeeId?: string | null }) {
    const filter: Record<string, unknown> = {
      date: { $gte: q.from, $lte: q.to },
      deletedAt: null,
      'items.0': { $exists: true },
    };
    if (q.vehicleId) filter.vehicleId = oid(q.vehicleId);
    if (q.employeeId) {
      const e = oid(q.employeeId);
      filter.$or = [{ crew: e }, { 'items.shares.employeeId': e }];
    }
    return this.model.find(filter).sort({ date: -1, vehicleId: 1 }).lean();
  }

  /** Eng birinchi (bo'sh bo'lmagan) hisobot sanasi */
  async earliestDate(): Promise<string | null> {
    const r = await this.model
      .findOne({ deletedAt: null, 'items.0': { $exists: true } })
      .sort({ date: 1 })
      .select('date')
      .lean();
    return r?.date ?? null;
  }

  history(reportId: Id, limit = 15) {
    return this.audit.findForEntity(AuditEntity.DailyReport, oid(reportId), limit);
  }

  /** Xodim hozir qaysi sanalar uchun hisobot kirita/tahrirlay oladi */
  employeeEditableDates(): string[] {
    const today = todayKey();
    return now().hour() < REPORT_GRACE_HOUR ? [today, addDays(today, -1)] : [today];
  }

  canEmployeeEdit(report: Pick<DailyReport, 'date'>, item: Pick<ReportItem, 'createdBy'>, actor: Actor) {
    return item.createdBy.equals(actor.id) && this.employeeEditableDates().includes(report.date);
  }

  // ─────────────────────────── Yozish ───────────────────────────

  /** Mashinaning shu kungi hisoboti (bo'lmasa yaratadi) */
  async getOrCreate(vehicleId: Id, date: string, actorId: Id): Promise<DailyReportDocument> {
    const existing = await this.findByVehicleDate(vehicleId, date);
    if (existing) return existing;
    const vehicle = await this.vehicles.findById(vehicleId).lean();
    if (!vehicle) throw new DomainError('Mashina topilmadi.');
    const crew = await this.assignments.crewForVehicleOnDate(vehicleId, date);
    try {
      const created = await this.model.create({
        vehicleId: oid(vehicleId),
        date,
        crew: crew.map((c) => c._id),
        createdBy: oid(actorId),
      });
      await this.audit.log({
        entity: AuditEntity.DailyReport,
        entityId: created._id,
        action: AuditAction.Create,
        after: created,
        userId: oid(actorId),
        summary: 'Hisobot yaratildi',
      });
      return created;
    } catch (err) {
      // bir vaqtda ikki kishi yaratsa — unique index; mavjudini qaytaramiz
      if ((err as { code?: number }).code === 11000) {
        const r = await this.findByVehicleDate(vehicleId, date);
        if (r) return r;
      }
      throw err;
    }
  }

  /**
   * Hisobotga yuvilgan mashinalarni qo'shadi.
   * Ulush va chivi shu kungi ekipaj orasida teng bo'linadi.
   */
  async addItems(
    reportId: Id,
    inputs: ItemInput[],
    actor: Actor,
    opts: { collectedBy?: string } = {},
  ): Promise<MutationResult> {
    if (!inputs.length) throw new DomainError("Qo'shiladigan mashina yo'q.");
    const items = inputs.map(normalizeItem);
    for (const it of items) {
      const err = validateItem(it);
      if (err) throw new DomainError(`${it.carName || '?'}: ${err}`);
    }
    const { payRules } = await this.settings.get();

    return this.mutate(reportId, actor, async (doc) => {
      if (actor.role === Role.Employee && !this.employeeEditableDates().includes(doc.date)) {
        throw new DomainError("Bu kun uchun hisobot kiritish muddati o'tgan. Admin bilan bog'laning.");
      }

      // ekipajni yangilaymiz (kun davomida o'tkazish qo'shilgan bo'lishi mumkin)
      const crewNow = (await this.assignments.crewForVehicleOnDate(doc.vehicleId, doc.date)).map((c) =>
        String(c._id),
      );
      if (actor.role === Role.Employee && !crewNow.includes(actor.id)) crewNow.push(actor.id);
      if (!crewNow.length) {
        throw new DomainError("Bu mashinada shu kuni ishlaydigan xodim yo'q. Avval xodim biriktiring.");
      }
      // hozir ekipajda bo'lmagan (masalan, botga kirmagan) va hisobotda ulushi/chivisi yo'q
      // a'zolarni olib tashlaymiz — ular ekipaj ro'yxatida, bo'lishda ko'rinmasin
      const involved = new Set<string>();
      for (const it of doc.items) {
        involved.add(String(it.collectedBy));
        for (const s of [...it.shares, ...it.tipShares]) involved.add(String(s.employeeId));
      }
      const keep = doc.crew.filter((c) => crewNow.includes(String(c)) || involved.has(String(c)));
      if (keep.length !== doc.crew.length) doc.crew = keep;
      const crewSet = new Set(doc.crew.map(String));
      for (const id of crewNow) if (!crewSet.has(id)) doc.crew.push(oid(id));

      const collectedBy = opts.collectedBy ?? (actor.role === Role.Employee ? actor.id : crewNow[0]);
      if (!doc.crew.some((c) => c.equals(collectedBy))) {
        throw new DomainError("Pulni olgan xodim ekipajda yo'q.");
      }

      const startNo = doc.items.length + 1;
      for (const it of items) {
        const totalShare = computeShare(it.washPrice, payRules);
        doc.items.push({
          carName: it.carName,
          washPrice: it.washPrice,
          tip: it.tip,
          paymentType: mainMethod(it.payments),
          payments: it.payments,
          cashAmount: cashOf(it.payments),
          tipInHand: it.tipInHand,
          totalShare,
          shares: splitEqual(totalShare, crewNow).map((s) => ({ employeeId: oid(s.who), amount: s.amount })),
          tipShares: splitEqual(it.tip, crewNow).map((s) => ({ employeeId: oid(s.who), amount: s.amount })),
          collectedBy: oid(collectedBy),
          createdBy: oid(actor.id),
          sharesEditedByAdmin: false,
        } as ReportItem);
      }
      if (actor.role === Role.Employee && !doc.submittedBy.some((s) => s.equals(actor.id))) {
        doc.submittedBy.push(oid(actor.id));
      }

      const sum = items.reduce((a, b) => a + b.washPrice, 0);
      const range = items.length === 1 ? `${startNo}` : `${startNo}–${startNo + items.length - 1}`;
      return `+${items.length} ta mashina (${range}-qator), ${formatMoney(sum)}`;
    });
  }

  /** Qatorni tahrirlash. Xodim faqat o'zi kiritgan va muddati o'tmagan qatorni. */
  async updateItem(
    reportId: Id,
    itemId: Id,
    patch: { carName?: string; payments?: ItemPayment[]; tip?: number },
    actor: Actor,
  ): Promise<MutationResult> {
    const { payRules } = await this.settings.get();
    return this.mutate(reportId, actor, async (doc) => {
      const { item, no } = this.itemOrFail(doc, itemId);
      this.assertCanEdit(doc, item, actor);

      const changes: string[] = [];
      if (patch.carName !== undefined && patch.carName !== item.carName) {
        changes.push(`nomi ${item.carName} → ${patch.carName}`);
        item.carName = patch.carName;
      }
      if (patch.payments !== undefined) {
        const next = normalizeItem({ carName: item.carName, tip: item.tip, payments: patch.payments });
        const err = validateItem(next);
        if (err) throw new DomainError(err);
        const before = paymentsSummary(item.payments, formatMoney);
        const after = paymentsSummary(next.payments, formatMoney);
        if (before !== after) changes.push(`to'lov ${before} → ${after}`);
        item.payments = next.payments;
        item.cashAmount = cashOf(next.payments);
        item.paymentType = mainMethod(next.payments);
      }
      const washPrice = patch.payments?.reduce((a, p) => a + p.amount, 0);
      if (washPrice !== undefined && washPrice !== item.washPrice) {
        changes.push(`narx ${formatMoney(item.washPrice)} → ${formatMoney(washPrice)}`);
        item.washPrice = washPrice;
        const newShare = computeShare(item.washPrice, payRules);
        if (newShare !== item.totalShare || item.sharesEditedByAdmin) {
          // ulush o'zgardi — shu qatorda qatnashgan xodimlar orasida qayta teng bo'linadi
          const people = participants(item.shares, doc.crew);
          item.totalShare = newShare;
          item.shares = splitEqual(newShare, people).map((s) => ({ employeeId: s.who, amount: s.amount }));
          if (item.sharesEditedByAdmin) changes.push("ulush qayta teng bo'lindi");
          item.sharesEditedByAdmin = false;
        }
      }
      // chivi qayta kiritilsa — yangi qoida: chivi doim xodim qo'lida
      if (patch.tip !== undefined && item.tip > 0 && !item.tipInHand) {
        item.tipInHand = true;
        if (patch.tip === item.tip) changes.push("chivi xodim qo'lida");
      }
      if (patch.tip !== undefined && patch.tip !== item.tip) {
        item.tipInHand = true;
        changes.push(`chivi ${formatMoney(item.tip)} → ${formatMoney(patch.tip)}`);
        item.tip = patch.tip;
        const people = participants(item.tipShares, participants(item.shares, doc.crew));
        item.tipShares = splitEqual(item.tip, people).map((s) => ({ employeeId: s.who, amount: s.amount }));
      }
      const err = validateItem(itemAsParsed(item));
      if (err) throw new DomainError(err);
      if (!changes.length) return null;
      return `${no}-qator (${item.carName}): ${changes.join(', ')}`;
    });
  }

  async removeItem(reportId: Id, itemId: Id, actor: Actor): Promise<MutationResult> {
    return this.mutate(reportId, actor, async (doc) => {
      const { item, no } = this.itemOrFail(doc, itemId);
      this.assertCanEdit(doc, item, actor);
      doc.items.splice(no - 1, 1);
      return `${no}-qator o'chirildi (${item.carName}, ${formatMoney(item.washPrice)})`;
    });
  }

  /** Ulush va chivini qanday bo'lish (faqat admin) */
  async setSplit(reportId: Id, itemId: Id, mode: SplitMode, actor: Actor): Promise<MutationResult> {
    this.assertAdmin(actor);
    return this.mutate(reportId, actor, async (doc) => {
      const { item, no } = this.itemOrFail(doc, itemId);
      const inCrew = (id: string) => doc.crew.some((c) => c.equals(id));

      let people: Types.ObjectId[];
      if (mode.type === 'equal') {
        people = [...doc.crew];
        item.shares = splitEqual(item.totalShare, people).map((s) => ({ employeeId: s.who, amount: s.amount }));
        item.sharesEditedByAdmin = false;
      } else if (mode.type === 'single') {
        if (!inCrew(mode.employeeId)) throw new DomainError("Xodim ekipajda yo'q.");
        people = [oid(mode.employeeId)];
        item.shares = [{ employeeId: people[0], amount: item.totalShare }];
        item.sharesEditedByAdmin = true;
      } else {
        const amounts = mode.amounts.filter((a) => a.amount > 0);
        if (amounts.some((a) => !inCrew(a.employeeId))) throw new DomainError("Xodim ekipajda yo'q.");
        if (amounts.some((a) => !Number.isInteger(a.amount) || a.amount < 0)) {
          throw new DomainError("Summa noto'g'ri.");
        }
        const total = amounts.reduce((s, a) => s + a.amount, 0);
        if (total !== item.totalShare) {
          throw new DomainError(
            `Summalar yig'indisi ${formatMoney(total)}, ulush esa ${formatMoney(item.totalShare)}. Ular teng bo'lishi kerak.`,
          );
        }
        people = amounts.map((a) => oid(a.employeeId));
        item.shares = amounts.map((a) => ({ employeeId: oid(a.employeeId), amount: a.amount }));
        item.sharesEditedByAdmin = true;
      }
      item.tipShares = splitEqual(item.tip, people).map((s) => ({ employeeId: s.who, amount: s.amount }));
      return `${no}-qator (${item.carName}): ulush bo'linishi o'zgardi`;
    });
  }

  /** Pulni kim olgani (faqat admin) */
  async setCollector(reportId: Id, itemId: Id, employeeId: string, actor: Actor): Promise<MutationResult> {
    this.assertAdmin(actor);
    return this.mutate(reportId, actor, async (doc) => {
      const { item, no } = this.itemOrFail(doc, itemId);
      if (!doc.crew.some((c) => c.equals(employeeId))) throw new DomainError("Xodim ekipajda yo'q.");
      if (item.collectedBy.equals(employeeId)) return null;
      item.collectedBy = oid(employeeId);
      return `${no}-qator (${item.carName}): pulni olgan xodim o'zgardi`;
    });
  }

  // ─────────────────────────── Ichki ───────────────────────────

  private itemOrFail(doc: DailyReportDocument, itemId: Id) {
    const idx = doc.items.findIndex((i) => i._id.equals(String(itemId)));
    if (idx < 0) throw new DomainError("Qator topilmadi (o'chirilgan bo'lishi mumkin).");
    return { item: doc.items[idx], no: idx + 1 };
  }

  /** Tahrirlashni boshlashdan oldin tekshirish (ruxsat bo'lmasa DomainError) */
  async assertCanEditItem(reportId: Id, itemId: Id, actor: Actor): Promise<void> {
    const doc = await this.getOrFail(reportId);
    const { item } = this.itemOrFail(doc, itemId);
    this.assertCanEdit(doc, item, actor);
  }

  private assertCanEdit(doc: DailyReportDocument, item: ReportItem, actor: Actor) {
    if (actor.role === Role.Admin) return;
    if (!item.createdBy.equals(actor.id)) {
      throw new DomainError("Faqat o'zingiz kiritgan qatorni o'zgartira olasiz.");
    }
    if (!this.employeeEditableDates().includes(doc.date)) {
      throw new DomainError("Tahrirlash muddati o'tgan. O'zgartirish kerak bo'lsa, admin bilan bog'laning.");
    }
  }

  private assertAdmin(actor: Actor) {
    if (actor.role !== Role.Admin) throw new DomainError('Bu amal faqat admin uchun.');
  }

  /**
   * Hisobotni o'qib-o'zgartirib saqlaydi. Bir vaqtda ikki kishi o'zgartirsa
   * (VersionError) — qaytadan o'qib, qayta urinadi. fn null qaytarsa — o'zgarish yo'q.
   */
  private async mutate(
    reportId: Id,
    actor: Actor,
    fn: (doc: DailyReportDocument) => Promise<string | null>,
  ): Promise<MutationResult> {
    for (let attempt = 1; ; attempt++) {
      const doc = await this.getOrFail(reportId);
      const before = doc.toObject();
      const summary = await fn(doc);
      if (summary === null) return { report: doc, summary: '' };
      recomputeTotals(doc);
      doc.updatedBy = oid(actor.id);
      try {
        await doc.save();
      } catch (err) {
        if (err instanceof MongooseError.VersionError && attempt < 3) {
          this.logger.warn(`Hisobot ${String(reportId)}: bir vaqtda o'zgartirildi, qayta urinish`);
          continue;
        }
        throw err;
      }
      await this.audit.log({
        entity: AuditEntity.DailyReport,
        entityId: doc._id,
        action: AuditAction.Update,
        before,
        after: doc,
        userId: oid(actor.id),
        summary,
      });
      return { report: doc, summary };
    }
  }
}

/** Shu qatorda ulushi bor xodimlar; hech kim bo'lmasa — butun ekipaj */
function participants(
  list: Array<{ employeeId: Types.ObjectId; amount: number }>,
  fallback: Types.ObjectId[],
): Types.ObjectId[] {
  const ids = list.filter((s) => s.amount > 0).map((s) => s.employeeId);
  return ids.length ? ids : [...fallback];
}

export function recomputeTotals(doc: DailyReportDocument): void {
  const t = { cars: 0, washSum: 0, tipSum: 0, cashSum: 0, cardSum: 0, shareSum: 0 };
  for (const it of doc.items) {
    t.cars++;
    t.washSum += it.washPrice;
    t.tipSum += it.tip;
    const inHand = it.cashAmount + (it.tipInHand ? it.tip : 0);
    t.cashSum += inHand;
    t.cardSum += it.washPrice + it.tip - inHand;
    t.shareSum += it.totalShare;
  }
  doc.totals = t;
}

function itemAsParsed(it: ReportItem): ParsedItem {
  return {
    carName: it.carName,
    washPrice: it.washPrice,
    tip: it.tip,
    payments: it.payments.map((p) => ({ method: p.method, label: p.label, amount: p.amount, inHand: p.inHand })),
    tipInHand: it.tipInHand,
  };
}
