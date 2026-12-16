import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import ExcelJS from 'exceljs';
import { Model, Types } from 'mongoose';
import { formatDateKey, formatPeriod, Period } from '../../common/date.util';
import { LedgerType, MoneyMethod, PaidFrom } from '../../common/enums';
import { Category, DailyReport, User, Vehicle } from '../../database/schemas';
import { formatMoney } from '../../common/money.util';
import { paymentsSummary } from '../reports/report-parser';
import { StatsService } from './stats.service';

const MONEY = '#,##0';

const LEDGER_LABEL: Record<LedgerType, string> = {
  [LedgerType.Handover]: 'Xodim topshirdi (moyka puli)',
  [LedgerType.TipHandover]: 'Xodim topshirdi (chivi)',
  [LedgerType.Income]: 'Kirim',
  [LedgerType.Expense]: 'Xarajat',
  [LedgerType.Advance]: 'Avans',
  [LedgerType.Salary]: 'Ish haqi',
  [LedgerType.TipPayout]: 'Chivi qaytarildi',
  [LedgerType.Opening]: "Boshlang'ich qoldiq",
};

export interface ReportsExportInput {
  period: Period;
  reports: Array<DailyReport & { _id: Types.ObjectId }>;
  vehicleName: string | null;
  vehicleId: string | null;
  employeeName: string | null;
  employeeId: string | null;
  totals: { cars: number; wash: number; tip: number; cash: number; card: number; share: number };
  employee: { share: number; tip: number } | null;
}

/** "Damas • 01A123AA" — bir xil nomli mashinalarni ajratish uchun */
function vehicleLabel(v: { name: string; plateNumber?: string | null } | undefined): string {
  if (!v) return '';
  return v.plateNumber ? `${v.name} • ${v.plateNumber}` : v.name;
}

interface Col {
  header: string;
  key: string;
  width: number;
  money?: boolean;
}

/** Davr bo'yicha Excel hisobot */
@Injectable()
export class ExportService {
  constructor(
    private readonly stats: StatsService,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    @InjectModel(Category.name) private readonly categories: Model<Category>,
  ) {}

  fileName(p: Period): string {
    return p.from === p.to ? `hisobot_${p.from}.xlsx` : `hisobot_${p.from}_${p.to}.xlsx`;
  }

  async build(p: Period): Promise<Buffer> {
    const [ov, reports, entries, users, vehicles, categories] = await Promise.all([
      this.stats.overview(p),
      this.stats.reportsIn(p),
      this.stats.ledgerIn(p),
      this.users.find().lean(),
      this.vehicles.find().lean(),
      this.categories.find().lean(),
    ]);
    const userName = (id: unknown) => users.find((u) => u._id.equals(String(id)))?.fullName ?? '';
    const vehicleName = (id: unknown) => vehicleLabel(vehicles.find((v) => v._id.equals(String(id))));

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Toza Car Wash Bot';
    wb.created = new Date();

    // 1. Umumiy
    const sum = wb.addWorksheet('Umumiy');
    sum.columns = [
      { header: "Ko'rsatkich", key: 'k', width: 38 },
      { header: 'Qiymat', key: 'v', width: 18 },
    ];
    const t = ov.totals;
    const rows: Array<[string, number | string]> = [
      ['Davr', formatPeriod(p)],
      ['Kunlar', ov.days],
      ['Yuvilgan mashinalar', t.cars],
      ['Moyka daromadi', t.wash],
      ['Chivi (xodimlarniki)', t.tip],
      ['Naqd (moyka + chivi)', t.cash],
      ['Karta/Click (moyka + chivi)', t.card],
      ['Boshqa kirim', ov.otherIncome],
      ['Xarajatlar', ov.expenses],
      ...ov.expensesByCategory.map((c) => [`   ${c.name}`, c.amount] as [string, number]),
      ['Xodimlar ulushi', t.share],
      ['Berilgan avans', ov.advances],
      ["To'langan ish haqi", ov.salaries],
      ['SOF FOYDA', ov.netProfit],
    ];
    rows.forEach(([k, v]) => sum.addRow({ k, v }));
    sum.getColumn('v').numFmt = MONEY;
    sum.getRow(1).font = { bold: true };
    sum.getRow(sum.rowCount).font = { bold: true };
    sum.addRow({});
    sum.addRow({ k: 'Sof foyda = moyka + boshqa kirim − xarajatlar − ulushlar (chivi kirmaydi)' });

    // 2. Yuvishlar (har bir mashina)
    const yuv = this.sheet(
      wb,
      'Yuvishlar',
      [
        { header: 'Sana', key: 'date', width: 12 },
        { header: 'Xizmat mashinasi', key: 'vehicle', width: 22 },
        { header: '№', key: 'no', width: 5 },
        { header: 'Avtomobil', key: 'car', width: 20 },
        { header: 'Narx', key: 'price', width: 12, money: true },
        { header: 'Chivi', key: 'tip', width: 10, money: true },
        { header: "To'lov", key: 'pay', width: 28 },
        { header: 'Pulni oldi', key: 'collected', width: 16 },
        { header: 'Kiritdi', key: 'created', width: 16 },
        { header: 'Ulush', key: 'share', width: 10, money: true },
        { header: "Ulush bo'linishi", key: 'split', width: 34 },
      ],
      reports.flatMap((r) =>
        r.items.map((it, i) => ({
          date: formatDateKey(r.date),
          vehicle: vehicleName(r.vehicleId),
          no: i + 1,
          car: it.carName,
          price: it.washPrice,
          tip: it.tip,
          pay: paymentsSummary(it.payments, formatMoney),
          collected: userName(it.collectedBy),
          created: userName(it.createdBy),
          share: it.totalShare,
          split: it.shares.map((s) => `${userName(s.employeeId)} ${s.amount}`).join(', '),
        })),
      ),
    );
    this.mergeRuns(yuv, 'date', ['date']);
    this.mergeRuns(yuv, 'vehicle', ['date', 'vehicle']);

    // 3. Kunlar (mashina kesimida)
    const kun = this.sheet(
      wb,
      'Kunlar',
      [
        { header: 'Sana', key: 'date', width: 12 },
        { header: 'Xizmat mashinasi', key: 'vehicle', width: 22 },
        { header: 'Soni', key: 'cars', width: 8 },
        { header: 'Moyka', key: 'wash', width: 14, money: true },
        { header: 'Chivi', key: 'tip', width: 12, money: true },
        { header: 'Naqd', key: 'cash', width: 14, money: true },
        { header: 'Karta/Click', key: 'card', width: 14, money: true },
        { header: 'Ulush', key: 'share', width: 12, money: true },
        { header: 'Topshirdi', key: 'submitted', width: 24 },
      ],
      reports
        .filter((r) => r.items.length)
        .map((r) => ({
          date: formatDateKey(r.date),
          vehicle: vehicleName(r.vehicleId),
          cars: r.totals.cars,
          wash: r.totals.washSum,
          tip: r.totals.tipSum,
          cash: r.totals.cashSum,
          card: r.totals.cardSum,
          share: r.totals.shareSum,
          submitted: r.submittedBy.map(userName).join(', ') || 'admin',
        })),
    );
    this.mergeRuns(kun, 'date', ['date']);

    // 4. Mashinalar
    this.sheet(
      wb,
      'Mashinalar',
      [
        { header: 'Xizmat mashinasi', key: 'name', width: 22 },
        { header: 'Soni', key: 'cars', width: 8 },
        { header: 'Moyka', key: 'wash', width: 14, money: true },
        { header: 'Chivi', key: 'tip', width: 12, money: true },
        { header: 'Xarajat', key: 'expenses', width: 14, money: true },
        { header: 'Ulush', key: 'share', width: 14, money: true },
        { header: 'Foyda', key: 'profit', width: 14, money: true },
      ],
      ov.vehicles.map((v) => ({ ...v, name: vehicleName(v.id) || v.name })),
    );

    // 5. Xodimlar
    this.sheet(
      wb,
      'Xodimlar',
      [
        { header: 'Xodim', key: 'name', width: 20 },
        { header: 'Mashinalar', key: 'cars', width: 11 },
        { header: 'Ulush', key: 'share', width: 14, money: true },
        { header: 'Chivi', key: 'tip', width: 12, money: true },
        { header: 'Naqd oldi', key: 'cashCollected', width: 14, money: true },
        { header: "Qo'lidan xarajat", key: 'expensesFromHand', width: 15, money: true },
        { header: 'Avans', key: 'advances', width: 12, money: true },
        { header: 'Ish haqi', key: 'salaries', width: 12, money: true },
        { header: 'Chivi qaytarildi', key: 'tipPayouts', width: 15, money: true },
      ],
      ov.employees,
    );

    // 6. Kirim-chiqim
    this.sheet(
      wb,
      'Kirim-chiqim',
      [
        { header: 'Sana', key: 'date', width: 12 },
        { header: 'Turi', key: 'type', width: 26 },
        { header: 'Kategoriya', key: 'category', width: 16 },
        { header: 'Summa', key: 'amount', width: 14, money: true },
        { header: 'Usul', key: 'method', width: 8 },
        { header: 'Qaysi puldan', key: 'paidFrom', width: 14 },
        { header: 'Xodim', key: 'employee', width: 16 },
        { header: 'Xizmat mashinasi', key: 'vehicle', width: 22 },
        { header: 'Izoh', key: 'note', width: 24 },
        { header: 'Kiritdi', key: 'createdBy', width: 16 },
      ],
      entries.map((l) => ({
        date: formatDateKey(l.date),
        type: LEDGER_LABEL[l.type],
        category: categories.find((c) => l.categoryId && c._id.equals(l.categoryId))?.name ?? '',
        amount: l.amount,
        method: l.method === MoneyMethod.Cash ? 'naqd' : 'karta',
        paidFrom:
          l.type === LedgerType.Expense
            ? l.paidFrom === PaidFrom.EmployeeCash
              ? "xodim qo'lidan"
              : 'kassadan'
            : '',
        employee: l.employeeId ? userName(l.employeeId) : '',
        vehicle: l.vehicleId ? vehicleName(l.vehicleId) : '',
        note: l.note ?? '',
        createdBy: userName(l.createdBy),
      })),
    );

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** 📋 Hisobotlar filtri bo'yicha Excel: Umumiy, Kunlar (mashina kesimida), Yuvishlar */
  async buildReports(f: ReportsExportInput): Promise<Buffer> {
    const [users, vehicles] = await Promise.all([
      this.users.find().lean(),
      this.vehicles.find().lean(),
    ]);
    const userName = (id: unknown) => users.find((u) => u._id.equals(String(id)))?.fullName ?? '';
    const vehicleName = (id: unknown) => vehicleLabel(vehicles.find((v) => v._id.equals(String(id))));
    const reports = [...f.reports].sort((a, b) =>
      a.date === b.date ? 0 : a.date < b.date ? -1 : 1,
    );
    const emp = f.employeeId;
    const empShare = (shares: Array<{ employeeId: unknown; amount: number }>) =>
      shares.filter((s) => String(s.employeeId) === emp).reduce((n, s) => n + s.amount, 0);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Toza Car Wash Bot';
    wb.created = new Date();

    const sum = wb.addWorksheet('Umumiy');
    sum.columns = [
      { header: "Ko'rsatkich", key: 'k', width: 30 },
      { header: 'Qiymat', key: 'v', width: 24 },
    ];
    const t = f.totals;
    const rows: Array<[string, number | string]> = [
      ['Davr', formatPeriod(f.period)],
      ['Mashina', f.vehicleId ? vehicleName(f.vehicleId) : 'Hammasi'],
      ['Xodim', f.employeeName ?? 'Hammasi'],
      ['Ish kunlari', new Set(reports.map((r) => r.date)).size],
      ['Yuvilgan mashinalar', t.cars],
      ['Moyka', t.wash],
      ['Chivi', t.tip],
      ["Qo'lda (naqd)", t.cash],
      ['Firmaga (karta, Click, Payme...)', t.card],
      ['Ulushlar (jami)', t.share],
    ];
    if (f.employee && f.employeeName) {
      rows.push(
        [`${f.employeeName} — ulushi`, f.employee.share],
        [`${f.employeeName} — chivisi`, f.employee.tip],
      );
    }
    rows.forEach(([k, v]) => sum.addRow({ k, v }));
    sum.getColumn('v').numFmt = MONEY;
    sum.getRow(1).font = { bold: true };

    const kun = this.sheet(
      wb,
      'Kunlar',
      [
        { header: 'Sana', key: 'date', width: 12 },
        { header: 'Xizmat mashinasi', key: 'vehicle', width: 22 },
        { header: 'Soni', key: 'cars', width: 8 },
        { header: 'Moyka', key: 'wash', width: 14, money: true },
        { header: 'Chivi', key: 'tip', width: 12, money: true },
        { header: "Qo'lda (naqd)", key: 'cash', width: 14, money: true },
        { header: 'Firmaga', key: 'card', width: 14, money: true },
        { header: 'Ulush', key: 'share', width: 12, money: true },
        ...(emp
          ? [
              {
                header: `${f.employeeName ?? 'Xodim'} ulushi`,
                key: 'empShare',
                width: 16,
                money: true,
              },
            ]
          : []),
        { header: 'Ekipaj', key: 'crew', width: 24 },
        { header: 'Topshirdi', key: 'submitted', width: 24 },
      ],
      reports.map((r) => ({
        date: formatDateKey(r.date),
        vehicle: vehicleName(r.vehicleId),
        cars: r.totals.cars,
        wash: r.totals.washSum,
        tip: r.totals.tipSum,
        cash: r.totals.cashSum,
        card: r.totals.cardSum,
        share: r.totals.shareSum,
        empShare: emp ? r.items.reduce((n, it) => n + empShare(it.shares), 0) : undefined,
        crew: r.crew.map(userName).join(', '),
        submitted: r.submittedBy.map(userName).join(', ') || 'admin',
      })),
    );
    this.mergeRuns(kun, 'date', ['date']);

    const yuv = this.sheet(
      wb,
      'Yuvishlar',
      [
        { header: 'Sana', key: 'date', width: 12 },
        { header: 'Xizmat mashinasi', key: 'vehicle', width: 22 },
        { header: '№', key: 'no', width: 5 },
        { header: 'Avtomobil', key: 'car', width: 20 },
        { header: 'Moyka', key: 'price', width: 12, money: true },
        { header: 'Chivi', key: 'tip', width: 10, money: true },
        { header: "To'lov", key: 'pay', width: 30 },
        { header: 'Pulni oldi', key: 'collected', width: 16 },
        { header: 'Ulush', key: 'share', width: 10, money: true },
        ...(emp
          ? [
              {
                header: `${f.employeeName ?? 'Xodim'} ulushi`,
                key: 'empShare',
                width: 16,
                money: true,
              },
            ]
          : []),
        { header: "Ulush bo'linishi", key: 'split', width: 34 },
      ],
      reports.flatMap((r) =>
        r.items.map((it, i) => ({
          date: formatDateKey(r.date),
          vehicle: vehicleName(r.vehicleId),
          no: i + 1,
          car: it.carName,
          price: it.washPrice,
          tip: it.tip,
          pay: paymentsSummary(it.payments, formatMoney),
          collected: userName(it.collectedBy),
          share: it.totalShare,
          empShare: emp ? empShare(it.shares) : undefined,
          split: it.shares
            .map((s) => `${userName(s.employeeId)} ${formatMoney(s.amount)}`)
            .join(', '),
        })),
      ),
    );
    this.mergeRuns(yuv, 'date', ['date']);
    this.mergeRuns(yuv, 'vehicle', ['date', 'vehicle']);

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  reportsFileName(p: Period): string {
    return p.from === p.to ? `hisobotlar_${p.from}.xlsx` : `hisobotlar_${p.from}_${p.to}.xlsx`;
  }

  /**
   * Ketma-ket bir xil qiymatli kataklarni birlashtiradi (masalan bitta sanadagi
   * 3 ta yuvish — sana bitta katakda). groupBy — qaysi ustunlar bir xil bo'lsa guruh.
   */
  private mergeRuns(ws: ExcelJS.Worksheet, col: string, groupBy: string[]) {
    const c = ws.getColumn(col).number;
    const keyOf = (row: number) =>
      groupBy.map((k) => String(ws.getRow(row).getCell(ws.getColumn(k).number).value ?? '')).join('|');
    let start = 2;
    for (let r = 3; r <= ws.rowCount + 1; r++) {
      if (r <= ws.rowCount && keyOf(r) === keyOf(start)) continue;
      if (r - 1 > start) ws.mergeCells(start, c, r - 1, c);
      ws.getRow(start).getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
      start = r;
    }
  }

  private sheet(wb: ExcelJS.Workbook, name: string, cols: Col[], data: object[]) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    cols.filter((c) => c.money).forEach((c) => (ws.getColumn(c.key).numFmt = MONEY));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF7' } };
    data.forEach((d) => ws.addRow(d));
    if (data.length) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    }
    return ws;
  }
}
