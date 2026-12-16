import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Dayjs } from 'dayjs';
import { InlineKeyboard } from 'grammy';
import { Connection, Model } from 'mongoose';
import { formatDateKey, minutesOfDay, now, toDateKey } from '../common/date.util';
import { LedgerStatus, LedgerType } from '../common/enums';
import { formatMoney } from '../common/money.util';
import { LedgerEntry } from '../database/schemas';
import { ReportsService } from '../modules/reports/reports.service';
import { SettingsService } from '../modules/settings/settings.service';
import { BalanceService } from '../modules/ledger/balance.service';
import { StatsService } from '../modules/stats/stats.service';
import { AssignmentsService } from '../modules/vehicles/assignments.service';
import { VehiclesService } from '../modules/vehicles/vehicles.service';
import { CB } from './callbacks';
import { NotificationService } from './notification.service';
import { esc, T } from './texts/uz';

/** Belgilangan vaqtdan keyin shuncha daqiqa ichida ishga tushadi (server qayta yongan bo'lsa ham) */
const WINDOW_MINUTES = 15;

type Job = 'reminder1' | 'reminder2' | 'summary';

interface PendingVehicle {
  vehicleId: string;
  vehicleName: string;
  crew: Array<{ name: string; telegramId: number | null }>;
}

/**
 * Avtomatik xabarlar (Toshkent vaqti):
 *  - 1-eslatma (19:00) va 2-eslatma (21:00): hisobot topshirmagan mashina ekipajiga
 *  - kunlik xulosa (22:00): adminga
 */
@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(LedgerEntry.name) private readonly ledger: Model<LedgerEntry>,
    private readonly settings: SettingsService,
    private readonly reports: ReportsService,
    private readonly vehicles: VehiclesService,
    private readonly assignments: AssignmentsService,
    private readonly stats: StatsService,
    private readonly notifications: NotificationService,
    private readonly balances: BalanceService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    try {
      await this.run(now());
    } catch (err) {
      this.logger.error(`Eslatmalarda xato: ${(err as Error).stack}`);
    }
  }

  /** at — Toshkent vaqti (test uchun tashqaridan beriladi) */
  async run(at: Dayjs): Promise<Job[]> {
    const s = await this.settings.get();
    const date = toDateKey(at);
    const minute = at.hour() * 60 + at.minute();
    const due = (time: string | null) =>
      !!time && minute >= minutesOfDay(time) && minute < minutesOfDay(time) + WINDOW_MINUTES;

    const done: Job[] = [];
    if (due(s.reportReminderTime) && (await this.claim('reminder1', date))) {
      await this.remind(date, false);
      done.push('reminder1');
    }
    if (due(s.secondReminderTime) && (await this.claim('reminder2', date))) {
      await this.remind(date, true);
      done.push('reminder2');
    }
    if (due(s.adminDailySummaryTime) && (await this.claim('summary', date))) {
      await this.adminSummary(date);
      done.push('summary');
    }
    return done;
  }

  /** Bir kunda bir marta: bazada unique _id orqali (bir nechta jarayon bo'lsa ham) */
  private async claim(job: Job, date: string): Promise<boolean> {
    try {
      await this.connection
        .collection<{ _id: string; at: Date }>('scheduler_runs')
        .insertOne({ _id: `${job}:${date}`, at: new Date() });
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }

  /** Hisobot topshirilmagan faol mashinalar va ularning ekipaji */
  async pendingVehicles(date: string): Promise<PendingVehicle[]> {
    const result: PendingVehicle[] = [];
    for (const v of await this.vehicles.listActive()) {
      const crew = await this.assignments.crewForVehicleOnDate(v._id, date);
      if (!crew.length) continue;
      const report = await this.reports.findByVehicleDate(v._id, date);
      if (report && report.submittedBy.length) continue;
      result.push({
        vehicleId: String(v._id),
        vehicleName: v.name,
        crew: crew.map((c) => ({ name: c.fullName, telegramId: c.telegramId })),
      });
    }
    return result;
  }

  private async remind(date: string, second: boolean) {
    const pending = await this.pendingVehicles(date);
    const kb = new InlineKeyboard().text(T.rem.button, CB.repStart);
    let sent = 0;
    for (const p of pending) {
      const text = second ? T.rem.second(esc(p.vehicleName)) : T.rem.first(esc(p.vehicleName));
      for (const c of p.crew) {
        if (c.telegramId && (await this.notifications.sendTo(c.telegramId, text, { reply_markup: kb }))) sent++;
      }
    }
    this.logger.log(`${second ? '2' : '1'}-eslatma (${date}): ${sent} ta xodimga`);
  }

  async buildSummary(date: string): Promise<string> {
    const [ov, pending, reports, unconfirmed, snap] = await Promise.all([
      this.stats.overview({ from: date, to: date }),
      this.pendingVehicles(date),
      this.reports.listByDate(date),
      this.ledger.countDocuments({
        type: LedgerType.Handover,
        status: LedgerStatus.Pending,
        deletedAt: null,
      }),
      this.balances.snapshot(),
    ]);
    const t = ov.totals;
    const lines = [
      `📊 <b>Kunlik xulosa · ${formatDateKey(date)}</b>`,
      '',
      `🚗 ${t.cars} ta · 💰 ${formatMoney(t.wash)} · 🎁 ${formatMoney(t.tip)}`,
      `💵 Naqd ${formatMoney(t.cash)} · 💳 Karta/Click ${formatMoney(t.card)}`,
      `📤 Xarajat: ${formatMoney(ov.expenses)}`,
      `👷 Ulushlar: ${formatMoney(t.share)}`,
      `📈 <b>Kunlik foyda: ${formatMoney(ov.netProfit)}</b>`,
      '',
      '🚐 <b>Mashinalar:</b>',
    ];
    for (const v of ov.vehicles) {
      const r = reports.find((x) => String(x.vehicleId) === v.id);
      if (r && r.items.length) {
        lines.push(`${r.submittedBy.length ? '✅' : '📝'} ${esc(v.name)} — ${v.cars} ta · ${formatMoney(v.wash)}`);
      }
    }
    for (const p of pending) {
      if (reports.some((x) => String(x.vehicleId) === p.vehicleId && x.items.length)) continue;
      lines.push(`⏳ ${esc(p.vehicleName)} — topshirilmagan (${p.crew.map((c) => esc(c.name)).join(', ')})`);
    }
    const k = snap.kassa;
    const c = snap.chivisiz;
    let inHands = 0;
    for (const b of snap.employees.values()) inHands += Math.max(0, b.hand);
    lines.push(
      '',
      `💰 Kassa: ${formatMoney(k.cash + k.card)} (chivisiz ${formatMoney(c.cash + c.card)})`,
      `👷 Xodimlar qo'lida: ${formatMoney(inHands)}`,
    );
    if (unconfirmed) lines.push('', `💵 Tasdiqlanmagan pul topshirishlar: <b>${unconfirmed} ta</b>`);
    return lines.join('\n');
  }

  private async adminSummary(date: string) {
    const text = await this.buildSummary(date);
    await this.notifications.sendToAdmins(text, {
      reply_markup: new InlineKeyboard().text('📋 Batafsil', CB.day(date)),
    });
    this.logger.log(`Kunlik xulosa yuborildi (${date})`);
  }
}
