import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { formatDateKey, toDateKey, todayKey } from '../../common/date.util';
import { UsersService } from '../../modules/users/users.service';
import { AssignmentsService } from '../../modules/vehicles/assignments.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB, CBR } from '../callbacks';
import { BotContext } from '../context';
import { CONV } from '../conversations/admin.conversations';
import { InviteLinkService } from '../invite-link.service';
import { NotificationService } from '../notification.service';
import { BTN, esc, T } from '../texts/uz';
import { AdminViewsService } from '../views/admin-views.service';
import { VIEW_OPTS } from '../views/view';
import { action, enterConversation, enterFromCard, show } from './ui';
import { inviteKeyboard } from '../keyboards/invite';

/** 👷 Xodimlar (faqat admin) */
@Injectable()
export class EmployeesHandler {
  constructor(
    private readonly users: UsersService,
    private readonly vehicles: VehiclesService,
    private readonly assignments: AssignmentsService,
    private readonly views: AdminViewsService,
    private readonly invites: InviteLinkService,
    private readonly notifications: NotificationService,
  ) {}

  register(admin: Composer<BotContext>): void {
    admin.hears(BTN.employees, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.views.employeeList());
    });

    admin.callbackQuery(CB.empList, action((ctx) => show(ctx, this.views.employeeList())));
    admin.callbackQuery(CB.empPending, action((ctx) => show(ctx, this.views.pendingInvites())));
    admin.callbackQuery(CB.empAdd, (ctx) => enterConversation(ctx, CONV.addEmployee));
    admin.callbackQuery(CBR.empView, action((ctx) => show(ctx, this.views.employeeCard(ctx.match![1]))));
    admin.callbackQuery(CBR.empName, (ctx) => enterFromCard(ctx, CONV.editEmployeeName, ctx.match[1]));
    admin.callbackQuery(CBR.empPhone, (ctx) => enterFromCard(ctx, CONV.editEmployeePhone, ctx.match[1]));
    admin.callbackQuery(CBR.empTemp, (ctx) => enterFromCard(ctx, CONV.tempTransfer, ctx.match[1]));

    // doimiy mashina
    admin.callbackQuery(
      CBR.empVehicle,
      action((ctx) => show(ctx, this.views.employeeVehiclePicker(ctx.match![1]))),
    );
    admin.callbackQuery(
      CBR.empVehicleSet,
      action(async (ctx) => {
        const [, id, vehicleId] = ctx.match!;
        const before = await this.users.getEmployeeOrFail(id);
        const changed = !before.defaultVehicleId?.equals(vehicleId);
        const user = await this.users.setDefaultVehicle(id, vehicleId, ctx.user!._id);
        if (changed && user.telegramId) {
          const v = await this.vehicles.findById(vehicleId);
          await this.notifications.sendTo(user.telegramId, T.emp.notifyDefaultVehicle(esc(v?.name ?? '')));
        }
        await show(ctx, this.views.employeeCard(id));
      }, '✅ Saqlandi'),
    );

    // taklif havolasi
    admin.callbackQuery(
      CBR.empInvite,
      action(async (ctx) => {
        const id = ctx.match![1];
        const user = await this.users.getEmployeeOrFail(id);
        if (user.telegramId || !user.isActive) return show(ctx, this.views.employeeCard(id));
        const { link, expiresAt } = await this.invites.issue(user._id);
        await show(ctx, this.views.employeeCard(id));
        await ctx.reply(
          T.emp.inviteMessage(esc(user.fullName), link, formatDateKey(toDateKey(expiresAt))),
          { ...VIEW_OPTS, reply_markup: inviteKeyboard(link) },
        );
      }, '🔗 Yangi havola yaratildi'),
    );

    // o'chirish / faollashtirish
    admin.callbackQuery(
      CBR.empOff,
      action((ctx) => show(ctx, this.views.employeeCard(ctx.match![1], { confirmOff: true }))),
    );
    admin.callbackQuery(
      CBR.empOffYes,
      action(async (ctx) => {
        const id = ctx.match![1];
        await this.users.setEmployeeActive(id, false, ctx.user!._id);
        await show(ctx, this.views.employeeCard(id));
      }, "🚫 O'chirildi"),
    );
    admin.callbackQuery(
      CBR.empOn,
      action(async (ctx) => {
        const id = ctx.match![1];
        await this.users.setEmployeeActive(id, true, ctx.user!._id);
        await show(ctx, this.views.employeeCard(id));
      }, '✅ Faollashtirildi'),
    );

    // vaqtinchalik o'tkazishni bekor qilish
    admin.callbackQuery(
      CBR.asgDel,
      action(async (ctx) => {
        const a = await this.assignments.findById(ctx.match![1]);
        if (!a) return show(ctx, this.views.employeeList());
        await show(ctx, this.views.employeeCard(String(a.employeeId), { confirmAssignmentId: String(a._id) }));
      }),
    );
    admin.callbackQuery(
      CBR.asgDelYes,
      action(async (ctx) => {
        const before = await this.assignments.findById(ctx.match![1]);
        const a = await this.assignments.remove(ctx.match![1], ctx.user!._id);
        const user = await this.users.findById(a.employeeId);
        if (user?.telegramId && before) {
          // to'liq bekor qilingan bo'lsa — boshidan, boshlangan bo'lsa — bugundan
          const from = a.deletedAt ? before.dateFrom : todayKey();
          await this.notifications.sendTo(
            user.telegramId,
            T.emp.notifyTempCancelled(formatDateKey(from), formatDateKey(before.dateTo)),
          );
        }
        await show(ctx, this.views.employeeCard(String(a.employeeId)));
      }, '✅ Bekor qilindi'),
    );
  }
}
