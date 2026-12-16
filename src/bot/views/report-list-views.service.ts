import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InlineKeyboard } from 'grammy';
import { Model, Types } from 'mongoose';
import { formatDateShort, Period, todayKey } from '../../common/date.util';
import { Role } from '../../common/enums';
import { formatMoney } from '../../common/money.util';
import { DailyReport, User, Vehicle } from '../../database/schemas';
import {
  DAYS_PER_PAGE,
  describePeriod,
  filterPeriod,
  FilterPreset,
  normalizeFilter,
  ReportFilterState,
} from '../../modules/reports/report-filter';
import { ReportsService } from '../../modules/reports/reports.service';
import { CB } from '../callbacks';
import { esc } from '../texts/uz';
import { View, view } from './view';

type LeanReport = DailyReport & { _id: Types.ObjectId };

export interface DayRow {
  date: string;
  cars: number;
  wash: number;
  tip: number;
  reports: number;
}

export interface FilterData {
  state: ReportFilterState;
  period: Period;
  reports: LeanReport[];
  days: DayRow[];
  vehicleName: string | null;
  employeeName: string | null;
  totals: { cars: number; wash: number; tip: number; cash: number; card: number; share: number };
  /** xodim tanlangan bo'lsa — uning ulushi va chivisi */
  employee: { share: number; tip: number } | null;
}

const PRESET_LABEL: Record<Exclude<FilterPreset, 'range'>, string> = {
  today: 'Bugun',
  '7': '7 kun',
  '30': '30 kun',
  all: 'Hammasi',
};

/** 📋 Hisobotlar — filtr (davr / mashina / xodim), kunlar ro'yxati, Excel */
@Injectable()
export class ReportListViewsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    private readonly reports: ReportsService,
  ) {}

  // ─────────────────────────── Holat ───────────────────────────

  async getState(userId: string): Promise<ReportFilterState> {
    const u = await this.users.findById(userId).select('reportFilter').lean();
    return normalizeFilter(u?.reportFilter as Partial<ReportFilterState> | null);
  }

  async patchState(userId: string, patch: Partial<ReportFilterState>): Promise<ReportFilterState> {
    const next = normalizeFilter({ ...(await this.getState(userId)), ...patch });
    await this.users.updateOne(
      { _id: new Types.ObjectId(userId) },
      { $set: { reportFilter: next } },
    );
    return next;
  }

  // ─────────────────────────── Ma'lumot ───────────────────────────

  async load(userId: string): Promise<FilterData> {
    const state = await this.getState(userId);
    const today = todayKey();
    const earliest = state.preset === 'all' ? await this.reports.earliestDate() : null;
    const period = filterPeriod(state, today, earliest);

    const [reports, vehicle, employee] = await Promise.all([
      this.reports.listFiltered({
        ...period,
        vehicleId: state.vehicleId,
        employeeId: state.employeeId,
      }),
      state.vehicleId ? this.vehicles.findById(state.vehicleId).select('name').lean() : null,
      state.employeeId ? this.users.findById(state.employeeId).select('fullName').lean() : null,
    ]);

    const totals = { cars: 0, wash: 0, tip: 0, cash: 0, card: 0, share: 0 };
    const emp = state.employeeId ? { share: 0, tip: 0 } : null;
    const byDay = new Map<string, DayRow>();
    for (const r of reports as LeanReport[]) {
      const t = r.totals;
      totals.cars += t.cars;
      totals.wash += t.washSum;
      totals.tip += t.tipSum;
      totals.cash += t.cashSum;
      totals.card += t.cardSum;
      totals.share += t.shareSum;
      if (emp) {
        for (const it of r.items) {
          for (const s of it.shares)
            if (String(s.employeeId) === state.employeeId) emp.share += s.amount;
          for (const s of it.tipShares)
            if (String(s.employeeId) === state.employeeId) emp.tip += s.amount;
        }
      }
      const d = byDay.get(r.date) ?? { date: r.date, cars: 0, wash: 0, tip: 0, reports: 0 };
      d.cars += t.cars;
      d.wash += t.washSum;
      d.tip += t.tipSum;
      d.reports += 1;
      byDay.set(r.date, d);
    }
    // bugun davrga kirsa — hisobot bo'lmasa ham ko'rsatiladi (admin shu kunni ochib kirita oladi)
    if (period.from <= today && today <= period.to && !byDay.has(today)) {
      byDay.set(today, { date: today, cars: 0, wash: 0, tip: 0, reports: 0 });
    }
    const days = [...byDay.values()].sort((a, b) => (a.date < b.date ? 1 : -1));

    return {
      state,
      period,
      reports: reports as LeanReport[],
      days,
      vehicleName: vehicle?.name ?? null,
      employeeName: employee?.fullName ?? null,
      totals,
      employee: emp,
    };
  }

  // ─────────────────────────── Ko'rinishlar ───────────────────────────

  async listView(userId: string): Promise<View> {
    const d = await this.load(userId);
    const { state, totals: t } = d;
    const pages = Math.max(1, Math.ceil(d.days.length / DAYS_PER_PAGE));
    const page = Math.min(state.page, pages - 1);

    const lines = [
      '📋 <b>Hisobotlar</b>',
      '',
      `📅 ${describePeriod(state, d.period)}`,
      `🚐 Mashina: <b>${d.vehicleName ? esc(d.vehicleName) : 'hammasi'}</b>`,
      `👷 Xodim: <b>${d.employeeName ? esc(d.employeeName) : 'hammasi'}</b>`,
      '',
    ];
    if (t.cars) {
      lines.push(
        `🚗 Mashinalar: <b>${t.cars}</b>`,
        `💰 Moyka: <b>${formatMoney(t.wash)}</b>`,
        `🎁 Chivi: <b>${formatMoney(t.tip)}</b>`,
        `💵 Qo'lda (naqd): ${formatMoney(t.cash)} · 🏢 Firmaga: ${formatMoney(t.card)}`,
        `👷 Ulushlar: <b>${formatMoney(t.share)}</b>`,
      );
      if (d.employee && d.employeeName) {
        lines.push(
          `   └ ${esc(d.employeeName)}: ulush <b>${formatMoney(d.employee.share)}</b> · chivi ${formatMoney(d.employee.tip)}`,
        );
      }
    } else {
      lines.push("<i>Bu filtr bo'yicha hisobot yo'q.</i>");
    }
    if (d.days.length) {
      lines.push(
        '',
        `📆 Kunlar: ${d.days.length} ta` +
          (pages > 1 ? ` · ${page + 1}/${pages}-sahifa` : '') +
          ' — kunni tanlang 👇',
      );
    }

    const kb = new InlineKeyboard();
    const mark = (on: boolean, label: string) => (on ? `✅ ${label}` : label);
    kb.text(mark(state.preset === 'today', PRESET_LABEL.today), CB.rfPreset('today'))
      .text(mark(state.preset === '7', PRESET_LABEL['7']), CB.rfPreset('7'))
      .text(mark(state.preset === '30', PRESET_LABEL['30']), CB.rfPreset('30'))
      .row();
    kb.text(
      state.preset === 'range'
        ? `✅ ${formatDateShort(d.period.from)}–${formatDateShort(d.period.to)}`
        : '📅 Davr',
      CB.rfRange,
    )
      .text(mark(state.preset === 'all', PRESET_LABEL.all), CB.rfPreset('all'))
      .row();
    kb.text(`🚐 ${d.vehicleName ?? 'Barcha mashinalar'}`, CB.rfVehicleMenu)
      .text(`👷 ${d.employeeName ?? 'Barcha xodimlar'}`, CB.rfEmployeeMenu)
      .row();
    if (t.cars) kb.text('📎 Excel yuklab olish', CB.rfExcel).row();

    for (const day of d.days.slice(page * DAYS_PER_PAGE, (page + 1) * DAYS_PER_PAGE)) {
      const label = day.cars
        ? `${formatDateShort(day.date)} · ${day.cars} ta · ${formatMoney(day.wash)}` +
          (day.tip ? ` · 🎁 ${formatMoney(day.tip)}` : '')
        : `${formatDateShort(day.date)} · ⏳ hali hisobot yo'q`;
      kb.text(label, CB.day(day.date)).row();
    }
    if (pages > 1) {
      if (page > 0) kb.text('⬅️', CB.rfPage(page - 1));
      kb.text(`${page + 1}/${pages}`, CB.rfNoop);
      if (page < pages - 1) kb.text('➡️', CB.rfPage(page + 1));
      kb.row();
    }
    return view(lines.join('\n'), kb);
  }

  async vehiclePicker(userId: string): Promise<View> {
    const [state, list] = await Promise.all([
      this.getState(userId),
      this.vehicles.find().sort({ isActive: -1, name: 1 }).lean(),
    ]);
    const kb = new InlineKeyboard();
    kb.text(
      state.vehicleId ? 'Barcha mashinalar' : '✅ Barcha mashinalar',
      CB.rfVehicle('all'),
    ).row();
    list.forEach((v, i) => {
      const on = state.vehicleId === String(v._id);
      kb.text(`${on ? '✅ ' : ''}${v.isActive ? '' : '🚫 '}${v.name}`, CB.rfVehicle(String(v._id)));
      if (i % 2 === 1) kb.row();
    });
    if (list.length % 2 === 1) kb.row();
    kb.text('⬅️ Orqaga', CB.rfShow);
    return view("🚐 <b>Qaysi mashina bo'yicha?</b>", kb);
  }

  async employeePicker(userId: string): Promise<View> {
    const [state, list] = await Promise.all([
      this.getState(userId),
      // faqat botga kirgan xodimlar (o'chirilganlar ham — eski hisobotlari uchun)
      this.users
        .find({ role: Role.Employee, telegramId: { $ne: null } })
        .sort({ isActive: -1, fullName: 1 })
        .lean(),
    ]);
    const kb = new InlineKeyboard();
    kb.text(
      state.employeeId ? 'Barcha xodimlar' : '✅ Barcha xodimlar',
      CB.rfEmployee('all'),
    ).row();
    list.forEach((e, i) => {
      const on = state.employeeId === String(e._id);
      kb.text(
        `${on ? '✅ ' : ''}${e.isActive ? '' : '🚫 '}${e.fullName}`,
        CB.rfEmployee(String(e._id)),
      );
      if (i % 2 === 1) kb.row();
    });
    if (list.length % 2 === 1) kb.row();
    kb.text('⬅️ Orqaga', CB.rfShow);
    return view("👷 <b>Qaysi xodim bo'yicha?</b>", kb);
  }
}
