import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { diffDays, Period } from '../../common/date.util';
import { LedgerStatus, LedgerType, PaidFrom, Role } from '../../common/enums';
import { Category, DailyReport, LedgerEntry, User, Vehicle } from '../../database/schemas';

export interface MoneyTotals {
  cars: number;
  wash: number;
  tip: number;
  cash: number;
  card: number;
  share: number;
}

export interface VehicleStats extends MoneyTotals {
  id: string;
  name: string;
  expenses: number;
  profit: number;
}

export interface EmployeeStats {
  id: string;
  name: string;
  isActive: boolean;
  /** shu xodim ulush olgan mashinalar soni */
  cars: number;
  share: number;
  tip: number;
  /** mijozdan o'zi olgan naqd (moyka + chivi) */
  cashCollected: number;
  advances: number;
  salaries: number;
  tipPayouts: number;
  expensesFromHand: number;
}

export interface DayStats extends MoneyTotals {
  date: string;
  expenses: number;
}

export interface Overview {
  period: Period;
  days: number;
  totals: MoneyTotals;
  otherIncome: number;
  expenses: number;
  expensesByCategory: Array<{ name: string; amount: number }>;
  advances: number;
  salaries: number;
  /** moyka + boshqa kirim − xarajatlar − ulushlar (chivi xodimlarniki — kirmaydi) */
  netProfit: number;
  vehicles: VehicleStats[];
  employees: EmployeeStats[];
  daily: DayStats[];
}

const emptyTotals = (): MoneyTotals => ({ cars: 0, wash: 0, tip: 0, cash: 0, card: 0, share: 0 });

@Injectable()
export class StatsService {
  constructor(
    @InjectModel(DailyReport.name) private readonly reports: Model<DailyReport>,
    @InjectModel(LedgerEntry.name) private readonly ledger: Model<LedgerEntry>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Category.name) private readonly categories: Model<Category>,
  ) {}

  /** Davrdagi hisobotlar (o'chirilmagan) */
  reportsIn(p: Period) {
    return this.reports
      .find({ date: { $gte: p.from, $lte: p.to }, deletedAt: null })
      .sort({ date: 1 })
      .lean();
  }

  /** Davrdagi tasdiqlangan pul harakatlari */
  ledgerIn(p: Period) {
    return this.ledger
      .find({
        date: { $gte: p.from, $lte: p.to },
        deletedAt: null,
        status: LedgerStatus.Confirmed,
        type: { $ne: LedgerType.Opening },
      })
      .sort({ date: 1, createdAt: 1 })
      .lean();
  }

  async overview(p: Period): Promise<Overview> {
    const [reports, entries, vehicles, employees, categories] = await Promise.all([
      this.reportsIn(p),
      this.ledgerIn(p),
      this.vehicles.find().lean(),
      this.users.find({ role: Role.Employee }).lean(),
      this.categories.find().lean(),
    ]);

    const totals = emptyTotals();
    const vMap = new Map<string, VehicleStats>();
    const eMap = new Map<string, EmployeeStats>();
    const dMap = new Map<string, DayStats>();

    const vehicleOf = (id: Types.ObjectId | string) => {
      const k = String(id);
      if (!vMap.has(k)) {
        const v = vehicles.find((x) => x._id.equals(k));
        vMap.set(k, { id: k, name: v?.name ?? '?', ...emptyTotals(), expenses: 0, profit: 0 });
      }
      return vMap.get(k)!;
    };
    const employeeOf = (id: Types.ObjectId | string) => {
      const k = String(id);
      if (!eMap.has(k)) {
        const u = employees.find((x) => x._id.equals(k));
        eMap.set(k, {
          id: k,
          name: u?.fullName ?? '?',
          isActive: u?.isActive ?? false,
          cars: 0,
          share: 0,
          tip: 0,
          cashCollected: 0,
          advances: 0,
          salaries: 0,
          tipPayouts: 0,
          expensesFromHand: 0,
        });
      }
      return eMap.get(k)!;
    };
    const dayOf = (date: string) => {
      if (!dMap.has(date)) dMap.set(date, { date, ...emptyTotals(), expenses: 0 });
      return dMap.get(date)!;
    };

    // faol xodim va mashinalar 0 bo'lsa ham ko'rinsin
    vehicles.filter((v) => v.isActive).forEach((v) => vehicleOf(v._id));
    employees.filter((e) => e.isActive).forEach((e) => employeeOf(e._id));

    for (const r of reports) {
      const v = vehicleOf(r.vehicleId);
      const day = dayOf(r.date);
      for (const it of r.items) {
        const inHand = it.cashAmount + (it.tipInHand ? it.tip : 0);
        for (const t of [totals, v, day]) {
          t.cars++;
          t.wash += it.washPrice;
          t.tip += it.tip;
          t.share += it.totalShare;
          t.cash += inHand;
          t.card += it.washPrice + it.tip - inHand;
        }
        for (const s of it.shares) {
          const e = employeeOf(s.employeeId);
          e.share += s.amount;
          if (s.amount > 0) e.cars++;
        }
        for (const s of it.tipShares) employeeOf(s.employeeId).tip += s.amount;
        employeeOf(it.collectedBy).cashCollected += inHand;
      }
    }

    let otherIncome = 0;
    let expenses = 0;
    let advances = 0;
    let salaries = 0;
    const byCategory = new Map<string, number>();
    for (const l of entries) {
      switch (l.type) {
        case LedgerType.Income:
          otherIncome += l.amount;
          break;
        case LedgerType.Expense: {
          expenses += l.amount;
          dayOf(l.date).expenses += l.amount;
          if (l.vehicleId) vehicleOf(l.vehicleId).expenses += l.amount;
          if (l.paidFrom === PaidFrom.EmployeeCash && l.employeeId) {
            employeeOf(l.employeeId).expensesFromHand += l.amount;
          }
          const cat = categories.find((c) => l.categoryId && c._id.equals(l.categoryId))?.name ?? 'Boshqa';
          byCategory.set(cat, (byCategory.get(cat) ?? 0) + l.amount);
          break;
        }
        case LedgerType.Advance:
          advances += l.amount;
          if (l.employeeId) employeeOf(l.employeeId).advances += l.amount;
          break;
        case LedgerType.Salary:
          salaries += l.amount;
          if (l.employeeId) employeeOf(l.employeeId).salaries += l.amount;
          break;
        case LedgerType.TipPayout:
          if (l.employeeId) employeeOf(l.employeeId).tipPayouts += l.amount;
          break;
      }
    }

    for (const v of vMap.values()) v.profit = v.wash - v.expenses - v.share;

    return {
      period: p,
      days: diffDays(p.from, p.to) + 1,
      totals,
      otherIncome,
      expenses,
      expensesByCategory: [...byCategory.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
      advances,
      salaries,
      netProfit: totals.wash + otherIncome - expenses - totals.share,
      vehicles: [...vMap.values()].sort((a, b) => b.wash - a.wash || a.name.localeCompare(b.name)),
      employees: [...eMap.values()].sort((a, b) => b.share - a.share || a.name.localeCompare(b.name)),
      daily: [...dMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }
}
