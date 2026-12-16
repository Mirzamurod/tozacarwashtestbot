import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { LedgerStatus, LedgerType, MoneyMethod, OpeningKind, PaidFrom } from '../../common/enums';
import { DailyReport, LedgerEntry } from '../../database/schemas';

export interface ByMethod {
  cash: number;
  card: number;
}

export interface EmployeeBalance {
  id: string;
  /** qo'lidagi firma puli (moyka) */
  hand: number;
  /** qo'lidagi o'z chivisi */
  tipInHand: number;
  /** admin saqlab turgan chivisi (naqd / karta) */
  tipHeld: ByMethod;
  tipHeldTotal: number;
  /** jami hisoblangan ulush */
  earned: number;
  advances: number;
  salaries: number;
  tipPaid: number;
  openingOwed: number;
  /** firma xodimga qarz (ish haqi) */
  owed: number;
  /** tasdiqlanmagan topshirishlar */
  pendingWash: number;
  pendingTip: number;
}

export interface Snapshot {
  /** admindagi jami pul */
  kassa: ByMethod;
  /** shundan xodimlarning chivisi */
  chivi: ByMethod;
  /** firmaning o'z puli = kassa − chivi */
  chivisiz: ByMethod;
  employees: Map<string, EmployeeBalance>;
}

/** Balansni hisoblashga kerakli ledger maydonlari */
export type LedgerLike = Pick<
  LedgerEntry,
  'type' | 'amount' | 'method' | 'paidFrom' | 'openingKind' | 'employeeId' | 'status'
> & { _id?: Types.ObjectId };

export interface ReportAgg {
  handCash: Array<{ _id: Types.ObjectId; v: number }>;
  shares: Array<{ _id: Types.ObjectId; v: number }>;
  tipsCash: Array<{ _id: Types.ObjectId; v: number }>;
  tipsCard: Array<{ _id: Types.ObjectId; v: number }>;
  card: Array<{ _id: null; v: number }>;
}

const m = (method: MoneyMethod): keyof ByMethod => (method === MoneyMethod.Card ? 'card' : 'cash');

/**
 * Barcha balanslar har safar qayta hisoblanadi (hech qayerda saqlanmaydi):
 * daily_reports (yuvishlar) + ledger (tasdiqlangan pul harakatlari).
 */
@Injectable()
export class BalanceService {
  constructor(
    @InjectModel(DailyReport.name) private readonly reports: Model<DailyReport>,
    @InjectModel(LedgerEntry.name) private readonly ledger: Model<LedgerEntry>,
  ) {}

  /**
   * Hozirgi holat. adjust — simulyatsiya uchun: exclude (yozuvni hisobga olmaslik),
   * extra (hali saqlanmagan yozuvlarni qo'shish).
   */
  async snapshot(adjust: { exclude?: Types.ObjectId[]; extra?: LedgerLike[] } = {}): Promise<Snapshot> {
    const [agg, entries] = await Promise.all([this.reportAgg(), this.ledgerEntries()]);
    const excluded = new Set((adjust.exclude ?? []).map(String));
    const list: LedgerLike[] = [
      ...entries.filter((e) => !excluded.has(String(e._id))),
      ...(adjust.extra ?? []),
    ];
    return compute(agg, list);
  }

  private async reportAgg(): Promise<ReportAgg> {
    // moyka puli: cashAmount — xodim qo'lida, qolgani firma hisobida (karta/Click/Payme/boshqa)
    // chivi: tipInHand — xodim qo'lida, aks holda (eski karta yozuvlari) firma hisobida
    const tipInHand = { 'items.tipInHand': { $ne: false } };
    const tipToFirm = { 'items.tipInHand': false };
    const [res] = await this.reports.aggregate<ReportAgg>([
      { $match: { deletedAt: null } },
      { $unwind: '$items' },
      {
        $facet: {
          handCash: [
            { $group: { _id: '$items.collectedBy', v: { $sum: '$items.cashAmount' } } },
          ],
          shares: [
            { $unwind: '$items.shares' },
            { $group: { _id: '$items.shares.employeeId', v: { $sum: '$items.shares.amount' } } },
          ],
          tipsCash: [
            { $match: tipInHand },
            { $unwind: '$items.tipShares' },
            { $group: { _id: '$items.tipShares.employeeId', v: { $sum: '$items.tipShares.amount' } } },
          ],
          tipsCard: [
            { $match: tipToFirm },
            { $unwind: '$items.tipShares' },
            { $group: { _id: '$items.tipShares.employeeId', v: { $sum: '$items.tipShares.amount' } } },
          ],
          card: [
            {
              $group: {
                _id: null,
                v: {
                  $sum: {
                    $add: [
                      { $subtract: ['$items.washPrice', '$items.cashAmount'] },
                      { $cond: [{ $eq: ['$items.tipInHand', false] }, '$items.tip', 0] },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    ]);
    return res ?? { handCash: [], shares: [], tipsCash: [], tipsCard: [], card: [] };
  }

  private ledgerEntries() {
    return this.ledger
      .find({ deletedAt: null, status: { $ne: LedgerStatus.Rejected } })
      .select('type amount method paidFrom openingKind employeeId status')
      .lean();
  }
}

export function emptyEmployee(id: string): EmployeeBalance {
  return {
    id,
    hand: 0,
    tipInHand: 0,
    tipHeld: { cash: 0, card: 0 },
    tipHeldTotal: 0,
    earned: 0,
    advances: 0,
    salaries: 0,
    tipPaid: 0,
    openingOwed: 0,
    owed: 0,
    pendingWash: 0,
    pendingTip: 0,
  };
}

/** Sof funksiya — testlash oson */
export function compute(agg: ReportAgg, entries: LedgerLike[]): Snapshot {
  const kassa: ByMethod = { cash: 0, card: agg.card[0]?.v ?? 0 };
  const employees = new Map<string, EmployeeBalance>();
  const emp = (id: Types.ObjectId | string | null | undefined) => {
    const k = String(id);
    if (!employees.has(k)) employees.set(k, emptyEmployee(k));
    return employees.get(k)!;
  };

  agg.handCash.forEach((r) => (emp(r._id).hand += r.v));
  agg.shares.forEach((r) => (emp(r._id).earned += r.v));
  agg.tipsCash.forEach((r) => (emp(r._id).tipInHand += r.v));
  agg.tipsCard.forEach((r) => (emp(r._id).tipHeld.card += r.v));

  for (const e of entries) {
    const a = e.amount;
    const k = m(e.method);
    if (e.status === LedgerStatus.Pending) {
      if (e.type === LedgerType.Handover) emp(e.employeeId).pendingWash += a;
      if (e.type === LedgerType.TipHandover) emp(e.employeeId).pendingTip += a;
      continue;
    }
    if (e.status === LedgerStatus.Rejected) continue;

    switch (e.type) {
      case LedgerType.Opening:
        if (e.openingKind === OpeningKind.Kassa) kassa[k] += a;
        else if (e.openingKind === OpeningKind.EmployeeHand) emp(e.employeeId).hand += a;
        else if (e.openingKind === OpeningKind.EmployeeSalary) emp(e.employeeId).openingOwed += a;
        // admindagi chivi kassaning ICHIDA (kassa qoldig'iga allaqachon kirgan)
        else if (e.openingKind === OpeningKind.EmployeeTip) emp(e.employeeId).tipHeld[k] += a;
        break;
      case LedgerType.Handover:
        emp(e.employeeId).hand -= a;
        kassa[k] += a;
        break;
      case LedgerType.TipHandover:
        emp(e.employeeId).tipInHand -= a;
        emp(e.employeeId).tipHeld[k] += a;
        kassa[k] += a;
        break;
      case LedgerType.Income:
        kassa[k] += a;
        break;
      case LedgerType.Expense:
        if (e.paidFrom === PaidFrom.EmployeeCash) emp(e.employeeId).hand -= a;
        else kassa[k] -= a;
        break;
      case LedgerType.Advance:
        emp(e.employeeId).advances += a;
        kassa[k] -= a;
        break;
      case LedgerType.Salary:
        emp(e.employeeId).salaries += a;
        kassa[k] -= a;
        break;
      case LedgerType.TipPayout:
        emp(e.employeeId).tipHeld[k] -= a;
        emp(e.employeeId).tipPaid += a;
        kassa[k] -= a;
        break;
    }
  }

  const chivi: ByMethod = { cash: 0, card: 0 };
  for (const b of employees.values()) {
    // chivi bir usulda manfiy bo'lsa (masalan, karta chivisi naqd berilgan) — ikkinchisidan olinadi
    if (b.tipHeld.cash < 0) {
      b.tipHeld.card += b.tipHeld.cash;
      b.tipHeld.cash = 0;
    }
    if (b.tipHeld.card < 0) {
      b.tipHeld.cash += b.tipHeld.card;
      b.tipHeld.card = 0;
    }
    b.tipHeldTotal = b.tipHeld.cash + b.tipHeld.card;
    b.owed = b.openingOwed + b.earned - b.advances - b.salaries;
    chivi.cash += Math.max(0, b.tipHeld.cash);
    chivi.card += Math.max(0, b.tipHeld.card);
  }

  return {
    kassa,
    chivi,
    chivisiz: { cash: kassa.cash - chivi.cash, card: kassa.card - chivi.card },
    employees,
  };
}

export function employeeOf(s: Snapshot, id: Types.ObjectId | string): EmployeeBalance {
  return s.employees.get(String(id)) ?? emptyEmployee(String(id));
}
