import { Injectable } from '@nestjs/common';
import { Composer, InlineKeyboard } from 'grammy';
import { Role } from '../../common/enums';
import { LedgerService } from '../../modules/ledger/ledger.service';
import { Actor } from '../../modules/reports/reports.service';
import { UsersService } from '../../modules/users/users.service';
import { CB, CBR } from '../callbacks';
import { BotContext } from '../context';
import { MONEY_CONV } from '../conversations/money.conversations';
import { NotificationService } from '../notification.service';
import { BTN, esc, T } from '../texts/uz';
import { handoverText, MoneyViewsService } from '../views/money-views.service';
import { view } from '../views/view';
import { action, enterConversation, show } from './ui';

const actorOf = (ctx: BotContext): Actor => ({ id: String(ctx.user!._id), role: ctx.user!.role });

/** 💰 Kassa, 📥 Kirim, 📤 Chiqim, 💵 topshirish, 👛 hisobim, 📜 tarix */
@Injectable()
export class MoneyHandler {
  constructor(
    private readonly views: MoneyViewsService,
    private readonly ledger: LedgerService,
    private readonly users: UsersService,
    private readonly notifications: NotificationService,
  ) {}

  /** Admin ham, xodim ham (ruxsat view/servisda tekshiriladi) */
  registerCommon(pm: Composer<BotContext>): void {
    const emp = pm.filter((ctx) => ctx.user?.role === Role.Employee);
    emp.hears(BTN.handover, (ctx) => enterConversation(ctx, MONEY_CONV.handover));
    emp.hears(BTN.employeeExpense, (ctx) => enterConversation(ctx, MONEY_CONV.employeeExpense));
    emp.hears(BTN.myBalance, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.views.employeeBalance(String(ctx.user!._id), actorOf(ctx)));
    });
    emp.hears(BTN.myHistory, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.views.ledgerList('me', 0, actorOf(ctx)));
    });

    pm.callbackQuery(
      CBR.ledgerList,
      action((ctx) => show(ctx, this.views.ledgerList(ctx.match![1], Number(ctx.match![2]), actorOf(ctx)))),
    );
    pm.callbackQuery(
      CBR.ledgerView,
      action((ctx) => show(ctx, this.views.entryView(ctx.match![1], actorOf(ctx), { scope: ctx.match![2] }))),
    );
  }

  registerAdmin(admin: Composer<BotContext>): void {
    admin.hears(BTN.kassa, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.views.kassa());
    });
    admin.hears(BTN.income, (ctx) => enterConversation(ctx, MONEY_CONV.income));
    admin.hears(BTN.expense, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.expenseMenu());
    });
    admin.callbackQuery(CB.expenseMenu, action((ctx) => show(ctx, this.expenseMenu())));
    admin.callbackQuery(CB.expenseNew, (ctx) => enterConversation(ctx, MONEY_CONV.expense));
    admin.callbackQuery(CB.advanceNew, (ctx) => enterConversation(ctx, MONEY_CONV.advance));
    admin.callbackQuery(CB.payoutNew, (ctx) => enterConversation(ctx, MONEY_CONV.payout));

    admin.callbackQuery(CB.kassa, action((ctx) => show(ctx, this.views.kassa())));
    admin.callbackQuery(CB.kassaReceive, async (ctx) => {
      // eski Kassa xabaridagi tugmalar olib tashlanadi (ikki marta bosilmasin)
      await ctx.editMessageReplyMarkup().catch(() => {});
      await enterConversation(ctx, MONEY_CONV.receive);
    });
    admin.callbackQuery(CB.pendingList, action((ctx) => show(ctx, this.views.pendingList())));
    admin.callbackQuery(CBR.empMoney, (ctx) => {
      const [, kind, id] = ctx.match;
      if (kind === 'adv') return enterConversation(ctx, MONEY_CONV.advance, id);
      if (kind === 'pay') return enterConversation(ctx, MONEY_CONV.payout, id);
      return action((c) => show(c, this.views.employeeBalance(id, actorOf(c))))(ctx);
    });

    // topshirishni tasdiqlash / rad etish (adminga kelgan xabardan yoki ro'yxatdan)
    admin.callbackQuery(
      CBR.handover,
      action(async (ctx) => {
        const [, decision, groupId] = ctx.match!;
        const approve = decision === 'ok';
        const res = await this.ledger.decideHandover(groupId, approve, actorOf(ctx));
        const employee = await this.users.findById(res.employeeId);
        const g = { wash: res.wash, tip: res.tip, method: res.method };
        if (employee?.telegramId) {
          await this.notifications.sendTo(
            employee.telegramId,
            approve
              ? `✅ Admin qabul qildi: ${handoverText(g)}`
              : `❌ Admin topshirishni rad etdi: ${handoverText(g)}\nPul qo'lingizda hisoblanadi. Xato bo'lsa admin bilan gaplashing.`,
          );
        }
        const msg = ctx.callbackQuery!.message;
        if (msg && 'text' in msg && msg.text?.startsWith('⏳')) {
          await show(ctx, this.views.pendingList()); // ro'yxatdan bosilgan
        } else {
          await show(
            ctx,
            view(
              `${approve ? '✅' : '❌'} <b>${esc(employee?.fullName ?? '')}</b>: ${handoverText(g)} — ${approve ? 'qabul qilindi' : 'rad etildi'}`,
              new InlineKeyboard().text('💰 Kassa', CB.kassa),
            ),
          );
        }
      }),
    );

    // yozuvlar
    admin.callbackQuery(CBR.ledgerAct, (ctx) => {
      const [, act, id] = ctx.match;
      if (act === 'ea') return enterConversation(ctx, MONEY_CONV.editAmount, id);
      if (act === 'en') return enterConversation(ctx, MONEY_CONV.editNote, id);
      if (act === 'd') return action((c) => show(c, this.views.entryView(id, actorOf(c), { confirmDelete: true })))(ctx);
      if (act === 'dy') {
        return action(async (c) => {
          const e = await this.ledger.remove(id, actorOf(c));
          await show(c, this.views.ledgerList(e.employeeId ? String(e.employeeId) : 'all', 0, actorOf(c)));
        }, "🗑 O'chirildi")(ctx);
      }
      return action((c) => show(c, this.views.entryView(id, actorOf(c))))(ctx);
    });

    // boshlang'ich qoldiqlar
    admin.callbackQuery(CB.openings, action((ctx) => show(ctx, this.views.openings())));
    admin.callbackQuery(CBR.openingKassa, (ctx) => enterConversation(ctx, MONEY_CONV.openingKassa, ctx.match[1]));
    admin.callbackQuery(CB.openingEmployee, (ctx) => enterConversation(ctx, MONEY_CONV.openingEmployee));
  }

  private expenseMenu() {
    return view(
      T.money.expenseMenu,
      new InlineKeyboard()
        .text('📤 Xarajat', CB.expenseNew)
        .row()
        .text('💸 Avans', CB.advanceNew)
        .text('💼 Ish haqi / chivi', CB.payoutNew),
    );
  }
}
