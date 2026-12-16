import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InlineKeyboard } from 'grammy';
import { Model, Types } from 'mongoose';
import { formatDateShort } from '../common/date.util';
import { Role } from '../common/enums';
import { formatMoney } from '../common/money.util';
import { DailyReport, User } from '../database/schemas';
import { ParsedItem } from '../modules/reports/report-parser';
import { Actor } from '../modules/reports/reports.service';
import { VehiclesService } from '../modules/vehicles/vehicles.service';
import { CB } from './callbacks';
import { NotificationService } from './notification.service';
import { esc, T } from './texts/uz';

/** Hisobot bo'yicha bildirishnomalar */
@Injectable()
export class ReportNotifyService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly vehicles: VehiclesService,
    private readonly notifications: NotificationService,
  ) {}

  /** Xodim mashina qo'shdi → adminlarga */
  async submitted(report: DailyReport & { _id: Types.ObjectId }, actorId: string, items: ParsedItem[]) {
    const [actor, vehicle] = await Promise.all([
      this.users.findById(actorId).lean(),
      this.vehicles.findById(report.vehicleId),
    ]);
    const sum = items.reduce((s, i) => s + i.washPrice, 0);
    const tips = items.reduce((s, i) => s + i.tip, 0);
    await this.notifications.sendToAdmins(
      T.rep.notifyAdminSubmit(
        esc(actor?.fullName ?? '?'),
        esc(vehicle?.name ?? '?'),
        formatDateShort(report.date),
        items.length,
        formatMoney(sum),
        tips ? ` (🎁 ${formatMoney(tips)})` : '',
        report.totals.cars,
        formatMoney(report.totals.washSum),
      ),
      { reply_markup: this.viewButton(report._id) },
    );
  }

  /**
   * Hisobot o'zgardi: admin o'zgartirsa — ekipajga, xodim o'zgartirsa — adminlarga.
   */
  async changed(report: DailyReport & { _id: Types.ObjectId }, actor: Actor, summary: string) {
    if (!summary) return;
    const vehicle = await this.vehicles.findById(report.vehicleId);
    const vName = esc(vehicle?.name ?? '?');
    const date = formatDateShort(report.date);

    if (actor.role === Role.Admin) {
      const crew = await this.users
        .find({ _id: { $in: report.crew }, telegramId: { $ne: null }, isActive: true })
        .lean();
      const text = T.rep.notifyCrewEdit(vName, date, esc(summary));
      await Promise.all(
        crew
          .filter((u) => String(u._id) !== actor.id)
          .map((u) => this.notifications.sendTo(u.telegramId!, text, { reply_markup: this.viewButton(report._id) })),
      );
    } else {
      const user = await this.users.findById(actor.id).lean();
      await this.notifications.sendToAdmins(
        T.rep.notifyAdminEdit(esc(user?.fullName ?? '?'), vName, date, esc(summary)),
        { reply_markup: this.viewButton(report._id) },
      );
    }
  }

  private viewButton(reportId: Types.ObjectId) {
    return new InlineKeyboard().text(T.rep.view, CB.repView(String(reportId)));
  }
}
