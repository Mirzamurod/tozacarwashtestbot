import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer, InlineKeyboard } from 'grammy';
import { CategoryKind, MoneyMethod, OpeningKind, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney, parseMoney } from '../../common/money.util';
import { CategoriesService } from '../../modules/categories/categories.service';
import { BalanceService, employeeOf } from '../../modules/ledger/balance.service';
import { LedgerService, MAX_AMOUNT } from '../../modules/ledger/ledger.service';
import { Actor } from '../../modules/reports/reports.service';
import { UsersService } from '../../modules/users/users.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB } from '../callbacks';
import { BotContext, BotConversation, ConvContext } from '../context';
import { NotificationService } from '../notification.service';
import { esc, T } from '../texts/uz';
import { handoverText, MoneyViewsService } from '../views/money-views.service';
import { View, VIEW_OPTS } from '../views/view';
import { AskButton, askChoice, askText, chunk, confirm, external } from './helpers';

export const MONEY_CONV = {
  handover: 'handover',
  receive: 'receiveHandover',
  employeeExpense: 'employeeExpense',
  income: 'income',
  expense: 'expense',
  advance: 'advance',
  payout: 'payout',
  editAmount: 'ledgerEditAmount',
  editNote: 'ledgerEditNote',
  openingKassa: 'openingKassa',
  openingEmployee: 'openingEmployee',
} as const;

const AMT = 'amt:';
const PICK = 'pick:';
const M_CASH = 'm:cash';
const M_CARD = 'm:card';
const NO_VEHICLE = 'veh:none';

const EMP = (id: string): Actor => ({ id, role: Role.Employee });
const ADM = (id: string): Actor => ({ id, role: Role.Admin });

/**
 * Pul harakatlari suhbatlari. Birinchi argument — actorId.
 * Balans qoidalari LedgerService'da tekshiriladi; bu yerda faqat qulay ko'rsatmalar.
 */
@Injectable()
export class MoneyConversations {
  constructor(
    private readonly ledger: LedgerService,
    private readonly balances: BalanceService,
    private readonly categories: CategoriesService,
    private readonly users: UsersService,
    private readonly vehicles: VehiclesService,
    private readonly views: MoneyViewsService,
    private readonly notifications: NotificationService,
  ) {}

  register(composer: Composer<BotContext>): void {
    const add = (fn: (conv: BotConversation, ctx: ConvContext, ...args: string[]) => Promise<unknown>, id: string) =>
      composer.use(createConversation<BotContext, ConvContext>(fn, id));
    add(this.handover, MONEY_CONV.handover);
    add(this.receive, MONEY_CONV.receive);
    add(this.employeeExpense, MONEY_CONV.employeeExpense);
    add(this.income, MONEY_CONV.income);
    add(this.expense, MONEY_CONV.expense);
    add(this.advance, MONEY_CONV.advance);
    add(this.payout, MONEY_CONV.payout);
    add(this.editAmount, MONEY_CONV.editAmount);
    add(this.editNote, MONEY_CONV.editNote);
    add(this.openingKassa, MONEY_CONV.openingKassa);
    add(this.openingEmployee, MONEY_CONV.openingEmployee);
  }

  // ─────────────────────────── Xodim ───────────────────────────

  /** 💵 Adminga pul berdim */
  private handover = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const info = await external(conv, () => this.available(actorId));
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { wash: washAvail, tip: tipAvail } = info.value;
    if (washAvail <= 0 && tipAvail <= 0) return ctx.reply(T.money.nothingToHand);

    const amounts = await this.askHandoverAmounts(conv, ctx, washAvail, tipAvail, true);
    if (!amounts) return;
    const method = await this.askMethod(conv, ctx, T.money.askHandMethod, '💳 Kartaga o\'tkazdim');
    await confirm(conv, ctx, `💵 Adminga topshiryapsiz: ${handoverText({ ...amounts, method })}\n\nTasdiqlaysizmi?`);

    const r = await external(conv, async () => {
      const res = await this.ledger.handover(actorId, { ...amounts, method }, EMP(actorId));
      const me = await this.users.findById(actorId);
      await this.notifications.sendToAdmins(
        `💵 <b>${esc(me?.fullName ?? '')}</b> pul topshirdi: ${handoverText({ ...amounts, method })}\n\nOldingizmi?`,
        {
          reply_markup: new InlineKeyboard()
            .text('✅ Oldim', CB.handoverOk(res.groupId))
            .text('❌ Olmadim', CB.handoverNo(res.groupId)),
        },
      );
      return res;
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.money.handWaiting);
  };

  /** ⛽ Xarajat — xodim o'z qo'lidagi firma pulidan */
  private employeeExpense = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const info = await external(conv, async () => {
      const cats = await this.categories.listActive(CategoryKind.Expense, true);
      const b = employeeOf(await this.balances.snapshot(), actorId);
      return { cats: cats.map((c) => ({ id: String(c._id), name: c.name })), hand: b.hand };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { cats, hand } = info.value;
    if (!cats.length) return ctx.reply(T.money.noCategories);
    if (hand <= 0) return ctx.reply(T.money.noHandForExpense);

    const catId = await this.pickCategory(conv, ctx, `⛽ <b>Xarajat</b> (qo'lingizdagi ${formatMoney(hand)} dan)\n\nNimaga?`, cats);
    const amount = await this.askAmount(conv, ctx, T.money.askAmount, { max: hand, maxError: T.money.moreThanHand(formatMoney(hand)) });
    const note = await this.askNote(conv, ctx);
    const catName = cats.find((c) => c.id === catId)!.name;

    const r = await external(conv, async () => {
      const e = await this.ledger.employeeExpense(actorId, { categoryId: catId, amount, note }, EMP(actorId));
      const me = await this.users.findById(actorId);
      await this.notifications.sendToAdmins(
        `⛽ <b>${esc(me?.fullName ?? '')}</b> qo'lidagi puldan xarajat qildi: ${esc(catName)} — <b>${formatMoney(amount)}</b>` +
          (note ? `\n📝 ${esc(note)}` : ''),
        { reply_markup: new InlineKeyboard().text('👁 Ko\'rish', CB.ledgerView(String(e._id))) },
      );
      return null;
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(`✅ Saqlandi: ${esc(catName)} — ${formatMoney(amount)}`);
  };

  // ─────────────────────────── Admin ───────────────────────────

  /** Admin xodimdan pul olganini o'zi yozadi (darhol tasdiqlangan) */
  private receive = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const employeeId = await this.pickEmployee(conv, ctx, '💵 Kimdan pul oldingiz?', true, false, {
      text: '⬅️ Orqaga',
      data: CB.kassa,
    });
    if (!employeeId) return;
    const info = await external(conv, () => this.available(employeeId));
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { wash, tip, name } = info.value;
    if (wash <= 0 && tip <= 0) return ctx.reply(T.money.employeeHasNothing(esc(name)));
    const amounts = await this.askHandoverAmounts(conv, ctx, wash, tip, false);
    if (!amounts) return;
    const method = await this.askMethod(conv, ctx, T.money.askMethod, '💳 Karta orqali');
    await confirm(conv, ctx, `💵 ${esc(name)} dan oldingiz: ${handoverText({ ...amounts, method })}\n\nTasdiqlaysizmi?`);
    const r = await external(conv, async () => {
      await this.ledger.handover(employeeId, { ...amounts, method }, ADM(actorId));
      await this.notifyEmployee(employeeId, `✅ Admin sizdan pul oldi: ${handoverText({ ...amounts, method })}`);
      return this.views.kassa();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  /** 📥 Kirim */
  private income = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const cats = await external(conv, async () =>
      (await this.categories.listActive(CategoryKind.Income)).map((c) => ({ id: String(c._id), name: c.name })),
    );
    if (!cats.ok) return ctx.reply(`❗️ ${cats.error}`);
    if (!cats.value.length) return ctx.reply(T.money.noCategories);
    const catId =
      cats.value.length === 1 ? cats.value[0].id : await this.pickCategory(conv, ctx, '📥 <b>Kirim</b>\n\nTurini tanlang:', cats.value);
    const amount = await this.askAmount(conv, ctx, `📥 <b>Kirim</b> · ${esc(cats.value.find((c) => c.id === catId)!.name)}\n\n${T.money.askAmount}`);
    const method = await this.askMethod(conv, ctx, T.money.askMethod);
    const note = await this.askNote(conv, ctx);
    const r = await external(conv, async () => {
      await this.ledger.income({ categoryId: catId, amount, method, note }, ADM(actorId));
      return this.views.kassa();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(`✅ Kirim saqlandi: ${formatMoney(amount)}`);
    await this.send(ctx, r.value);
  };

  /** 📤 Xarajat (kassadan) */
  private expense = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const info = await external(conv, async () => {
      const [cats, vehicles, s] = await Promise.all([
        this.categories.listActive(CategoryKind.Expense),
        this.vehicles.listActive(),
        this.balances.snapshot(),
      ]);
      return {
        cats: cats.map((c) => ({ id: String(c._id), name: c.name })),
        vehicles: vehicles.map((v) => ({ id: String(v._id), name: v.name })),
        free: s.chivisiz,
      };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { cats, vehicles, free } = info.value;
    if (!cats.length) return ctx.reply(T.money.noCategories);

    const catId = await this.pickCategory(
      conv,
      ctx,
      `📤 <b>Xarajat</b>\nIshlatish mumkin (chivisiz): 💵 ${formatMoney(free.cash)} · 💳 ${formatMoney(free.card)}\n\nNimaga?`,
      cats,
    );
    const amount = await this.askAmount(conv, ctx, T.money.askAmount);
    const method = await this.askMethod(conv, ctx, T.money.askMethod);
    let vehicleId: string | null = null;
    if (vehicles.length) {
      const v = await askChoice(conv, ctx, '🚐 Qaysi mashinaga tegishli?', [
        ...chunk(vehicles.map((x) => ({ text: x.name, data: PICK + x.id })), 2),
        [{ text: '🏢 Umumiy (mashinaga emas)', data: NO_VEHICLE }],
      ]);
      vehicleId = v === NO_VEHICLE ? null : v.slice(PICK.length);
    }
    const note = await this.askNote(conv, ctx);
    const r = await external(conv, async () => {
      await this.ledger.expense({ categoryId: catId, amount, method, vehicleId, note }, ADM(actorId));
      return this.views.kassa();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(`✅ Xarajat saqlandi: ${esc(cats.find((c) => c.id === catId)!.name)} — ${formatMoney(amount)}`);
    await this.send(ctx, r.value);
  };

  /** 💸 Avans */
  private advance = async (conv: BotConversation, ctx: ConvContext, actorId: string, presetEmployee?: string) => {
    const employeeId = presetEmployee || (await this.pickEmployee(conv, ctx, '💸 <b>Avans</b>\n\nKimga?'));
    if (!employeeId) return;
    const info = await external(conv, async () => {
      const e = await this.users.getEmployeeOrFail(employeeId);
      const b = employeeOf(await this.balances.snapshot(), employeeId);
      return { name: e.fullName, owed: b.owed };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { name, owed } = info.value;
    const amount = await this.askAmount(
      conv,
      ctx,
      `💸 <b>${esc(name)}</b>ga avans\nIsh haqi qoldig'i: ${formatMoney(owed)}\n\n${T.money.askAmount}`,
    );
    const method = await this.askMethod(conv, ctx, T.money.askMethod);
    const note = await this.askNote(conv, ctx);
    const r = await external(conv, async () => {
      await this.ledger.advance(employeeId, { amount, method, note }, ADM(actorId));
      await this.notifyEmployee(employeeId, `💸 Sizga avans berildi: <b>${formatMoney(amount)}</b> (${method === MoneyMethod.Card ? 'karta' : 'naqd'})`);
      return this.views.employeeBalance(employeeId, ADM(actorId));
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  /** 💼 Ish haqi va/yoki admindagi chivini berish */
  private payout = async (conv: BotConversation, ctx: ConvContext, actorId: string, presetEmployee?: string) => {
    const employeeId = presetEmployee || (await this.pickEmployee(conv, ctx, '💼 <b>Ish haqi</b>\n\nKimga?', false, true));
    if (!employeeId) return;
    const info = await external(conv, async () => {
      const e = await this.users.getEmployeeOrFail(employeeId);
      const b = employeeOf(await this.balances.snapshot(), employeeId);
      return { name: e.fullName, owed: b.owed, tip: b.tipHeldTotal };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { name, owed, tip } = info.value;
    const head = `💼 <b>${esc(name)}</b>\nIsh haqi qoldig'i: <b>${formatMoney(owed)}</b>\nAdmindagi chivisi: <b>${formatMoney(tip)}</b>`;

    const salaryButtons: AskButton[][] = [];
    if (owed > 0) salaryButtons.push([{ text: `Hammasi (${formatMoney(owed)})`, data: AMT + owed }]);
    salaryButtons.push([{ text: "Ish haqi bermayman", data: AMT + 0 }]);
    const salary = await this.askAmount(conv, ctx, `${head}\n\n💼 Qancha ish haqi berasiz?`, { buttons: salaryButtons, allowZero: true });
    let tipAmount = 0;
    if (tip > 0) {
      tipAmount = await this.askAmount(conv, ctx, `🎁 Chivisidan qancha qaytarasiz? (admindagi: ${formatMoney(tip)})`, {
        buttons: [[{ text: `Hammasi (${formatMoney(tip)})`, data: AMT + tip }], [{ text: "Chivi bermayman", data: AMT + 0 }]],
        allowZero: true,
        max: tip,
        maxError: `Admindagi chivisi ${formatMoney(tip)}.`,
      });
    }
    if (!salary && !tipAmount) return ctx.reply(T.conv.cancelled);
    const method = await this.askMethod(conv, ctx, T.money.askMethod);
    const parts = [salary && `ish haqi ${formatMoney(salary)}`, tipAmount && `chivi ${formatMoney(tipAmount)}`].filter(Boolean);
    await confirm(
      conv,
      ctx,
      `💼 ${esc(name)}ga: <b>${parts.join(' + ')}</b> = <b>${formatMoney(salary + tipAmount)}</b> (${method === MoneyMethod.Card ? 'karta' : 'naqd'})` +
        (salary > owed ? `\n\n⚠️ Ish haqi qoldig'idan ${formatMoney(salary - owed)} ko'p — oldindan to'lov bo'ladi.` : '') +
        '\n\nTasdiqlaysizmi?',
    );
    const r = await external(conv, async () => {
      await this.ledger.payout(employeeId, { salary, tip: tipAmount, method, note: null }, ADM(actorId));
      await this.notifyEmployee(employeeId, `💼 Sizga berildi: <b>${parts.join(' + ')}</b> (${method === MoneyMethod.Card ? 'karta' : 'naqd'})`);
      return this.views.employeeBalance(employeeId, ADM(actorId));
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  // ─────────────────────────── Tahrirlash ───────────────────────────

  private editAmount = async (conv: BotConversation, ctx: ConvContext, actorId: string, entryId: string) => {
    const cur = await external(conv, async () => {
      const e = await this.ledger.findById(entryId);
      if (!e) throw new DomainError('Yozuv topilmadi.');
      return e.amount;
    });
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const amount = await this.askAmount(conv, ctx, `✏️ Hozirgi summa: <b>${formatMoney(cur.value)}</b>\n\nYangi summa?`);
    const r = await external(conv, async () => {
      await this.ledger.update(entryId, { amount }, ADM(actorId));
      return this.views.entryView(entryId, ADM(actorId));
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  private editNote = async (conv: BotConversation, ctx: ConvContext, actorId: string, entryId: string) => {
    const raw = await askText(conv, ctx, '📝 Yangi izoh (200 belgigacha):', {
      extraButtons: [[{ text: "🗑 Izohni o'chirish", data: 'note:del' }]],
      validate: (t) => (t.length > 200 ? 'Izoh juda uzun.' : null),
    });
    const note = raw === 'note:del' ? null : raw;
    const r = await external(conv, async () => {
      await this.ledger.update(entryId, { note }, ADM(actorId));
      return this.views.entryView(entryId, ADM(actorId));
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  // ─────────────────────────── Boshlang'ich qoldiqlar ───────────────────────────

  private openingKassa = async (conv: BotConversation, ctx: ConvContext, actorId: string, m: string) => {
    const method = m === 'card' ? MoneyMethod.Card : MoneyMethod.Cash;
    const amount = await this.askAmount(
      conv,
      ctx,
      `🏁 Kassadagi ${method === MoneyMethod.Card ? '💳 kartadagi' : '💵 naqd'} boshlang'ich qoldiq?\n<i>0 — o'chirish</i>`,
      { allowZero: true },
    );
    const r = await external(conv, async () => {
      await this.ledger.setOpening(OpeningKind.Kassa, { method }, amount, ADM(actorId));
      return this.views.openings();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  private openingEmployee = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const employeeId = await this.pickEmployee(conv, ctx, "🏁 Qaysi xodimning boshlang'ich qoldig'i?", false, true);
    if (!employeeId) return;
    const steps: Array<[OpeningKind, string]> = [
      [OpeningKind.EmployeeHand, "💵 Hozir qo'lidagi firma puli (moyka puli)?"],
      [OpeningKind.EmployeeSalary, '💼 Firma unga qancha ish haqi qarz (berilmagan ish haqi)?'],
      [OpeningKind.EmployeeTip, '🎁 Admin saqlab turgan chivisi?'],
    ];
    for (const [kind, q] of steps) {
      const raw = await askText(conv, ctx, `${q}\n<i>0 — o'chirish</i>`, {
        skipLabel: "⏭ O'zgartirmaslik",
        validate: (t) => (parseMoney(t) === null && t.trim() !== '0' ? T.money.badAmount : null),
      });
      if (raw === null) continue;
      const amount = raw.trim() === '0' ? 0 : parseMoney(raw)!;
      const r = await external(conv, () => this.ledger.setOpening(kind, { employeeId }, amount, ADM(actorId)).then(() => null));
      if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    }
    const v = await external(conv, () => this.views.openings());
    if (!v.ok) return;
    await ctx.reply(T.conv.done);
    await this.send(ctx, v.value);
  };

  // ─────────────────────────── Yordamchi ───────────────────────────

  private async available(employeeId: string) {
    const e = await this.users.getEmployeeOrFail(employeeId);
    const b = employeeOf(await this.balances.snapshot(), employeeId);
    return { name: e.fullName, wash: b.hand - b.pendingWash, tip: b.tipInHand - b.pendingTip };
  }

  private async askHandoverAmounts(
    conv: BotConversation,
    ctx: ConvContext,
    washAvail: number,
    tipAvail: number,
    self: boolean,
  ): Promise<{ wash: number; tip: number } | null> {
    // ikkalasi ham bo'lsa — eng ko'p uchraydigan variantlar bitta tugmada
    if (washAvail > 0 && tipAvail > 0) {
      const who = self ? "Qo'lingizda" : "Qo'lida";
      const pick = await askChoice(
        conv,
        ctx,
        `👛 ${who}:\n💵 Moyka puli: <b>${formatMoney(washAvail)}</b>\n🎁 Chivi: <b>${formatMoney(tipAvail)}</b>\n\n` +
          (self ? 'Adminga nimani berasiz?' : 'Nimani oldingiz?'),
        [
          [{ text: `💵+🎁 Hammasi (${formatMoney(washAvail + tipAvail)})`, data: 'q:all' }],
          [{ text: `💵 Faqat moyka puli (${formatMoney(washAvail)})`, data: 'q:wash' }],
          [{ text: `🎁 Faqat chivi (${formatMoney(tipAvail)})`, data: 'q:tip' }],
          [{ text: '✍️ Boshqa summa', data: 'q:custom' }],
        ],
        { noCancel: true },
      );
      if (pick === 'q:all') return { wash: washAvail, tip: tipAvail };
      if (pick === 'q:wash') return { wash: washAvail, tip: 0 };
      if (pick === 'q:tip') return { wash: 0, tip: tipAvail };
    }
    let wash = 0;
    if (washAvail > 0) {
      wash = await this.askAmount(
        conv,
        ctx,
        `💵 ${self ? "Qo'lingizdagi" : "Qo'lidagi"} moyka puli: <b>${formatMoney(washAvail)}</b>\n\nQancha ${self ? 'berdingiz' : 'oldingiz'}?`,
        {
          buttons: [
            [{ text: `Hammasi (${formatMoney(washAvail)})`, data: AMT + washAvail }],
            ...(tipAvail > 0 ? [[{ text: 'Faqat chivi', data: AMT + 0 }]] : []),
          ],
          allowZero: tipAvail > 0,
          max: washAvail,
          maxError: `${self ? "Qo'lingizda" : "Qo'lida"} ${formatMoney(washAvail)} bor.`,
        },
      );
    }
    let tip = 0;
    if (tipAvail > 0) {
      tip = await this.askAmount(
        conv,
        ctx,
        `🎁 ${self ? "Qo'lingizdagi" : "Qo'lidagi"} chivi: <b>${formatMoney(tipAvail)}</b>\n` +
          `${self ? 'Adminga saqlashga berasizmi' : 'Saqlashga oldingizmi'}? Qancha?`,
        {
          buttons: [
            [{ text: `Hammasi (${formatMoney(tipAvail)})`, data: AMT + tipAvail }],
            [{ text: self ? 'Chivi bermayman' : "Chivi yo'q", data: AMT + 0 }],
          ],
          allowZero: true,
          max: tipAvail,
          maxError: `Chivi ${formatMoney(tipAvail)}.`,
        },
      );
    }
    if (!wash && !tip) {
      await ctx.reply(T.conv.cancelled);
      return null;
    }
    return { wash, tip };
  }

  private async askAmount(
    conv: BotConversation,
    ctx: ConvContext,
    question: string,
    opts: { buttons?: AskButton[][]; allowZero?: boolean; max?: number; maxError?: string } = {},
  ): Promise<number> {
    const raw = await askText(conv, ctx, question, {
      extraButtons: opts.buttons,
      validate: (t) => {
        const n = t.trim() === '0' ? 0 : parseMoney(t);
        if (n === null || n > MAX_AMOUNT) return T.money.badAmount;
        if (n === 0 && !opts.allowZero) return T.money.badAmount;
        if (opts.max !== undefined && n > opts.max) return opts.maxError ?? T.money.badAmount;
        return null;
      },
    });
    if (raw!.startsWith(AMT)) return Number(raw!.slice(AMT.length));
    return raw!.trim() === '0' ? 0 : parseMoney(raw!)!;
  }

  private async askMethod(conv: BotConversation, ctx: ConvContext, q: string, cardLabel = '💳 Karta') {
    const m = await askChoice(conv, ctx, q, [[{ text: '💵 Naqd', data: M_CASH }, { text: cardLabel, data: M_CARD }]]);
    return m === M_CARD ? MoneyMethod.Card : MoneyMethod.Cash;
  }

  private async askNote(conv: BotConversation, ctx: ConvContext): Promise<string | null> {
    return askText(conv, ctx, '📝 Izoh (ixtiyoriy):', {
      skipLabel: '⏭ Izohsiz',
      validate: (t) => (t.length > 200 ? 'Izoh juda uzun (200 belgigacha).' : null),
    });
  }

  private async pickCategory(conv: BotConversation, ctx: ConvContext, q: string, cats: Array<{ id: string; name: string }>) {
    // birinchi qadam — ❌ tugmasi shart emas (menyu tugmasi bilan chiqib ketsa bo'ladi)
    const c = await askChoice(conv, ctx, q, chunk(cats.map((x) => ({ text: x.name, data: PICK + x.id })), 2), {
      noCancel: true,
    });
    return c.slice(PICK.length);
  }

  /** withMoney — faqat qo'lida puli borlar */
  private async pickEmployee(
    conv: BotConversation,
    ctx: ConvContext,
    q: string,
    withMoney = false,
    inactiveWithBalance = false,
    back?: AskButton,
  ): Promise<string | null> {
    const list = await external(conv, async () => {
      const [emps, s] = await Promise.all([this.users.listEmployees(), this.balances.snapshot()]);
      return emps
        .map((e) => {
          const b = employeeOf(s, e._id);
          const money = b.hand - b.pendingWash + b.tipInHand - b.pendingTip;
          const open = money > 0 || b.owed > 0 || b.tipHeldTotal > 0;
          // taklifni qabul qilmagan xodim hech qayerda tanlanmaydi (hisobi bo'lmasa)
          const joined = e.telegramId !== null || open;
          return { id: String(e._id), name: e.isActive ? e.fullName : `🚫 ${e.fullName}`, money, keep: joined && (e.isActive || ((withMoney || inactiveWithBalance) && open)) };
        })
        .filter((e) => e.keep && (!withMoney || e.money > 0));
    });
    if (!list.ok) {
      await ctx.reply(`❗️ ${list.error}`);
      return null;
    }
    if (!list.value.length) {
      await ctx.reply(withMoney ? T.money.nobodyHasMoney : T.money.noEmployees);
      return null;
    }
    const picked = await askChoice(
      conv,
      ctx,
      q,
      chunk(
        list.value.map((e) => ({ text: withMoney ? `${e.name} (${formatMoney(e.money)})` : e.name, data: PICK + e.id })),
        2,
      ),
      back ? { back } : {},
    );
    return picked.slice(PICK.length);
  }

  private async notifyEmployee(employeeId: string, text: string) {
    const e = await this.users.findById(employeeId);
    if (e?.telegramId) await this.notifications.sendTo(e.telegramId, text);
  }

  private async send(ctx: ConvContext, v: View) {
    await ctx.reply(v.text, { ...VIEW_OPTS, reply_markup: v.reply_markup });
  }
}
