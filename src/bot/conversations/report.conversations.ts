import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { formatDateKey, formatDateShort, parseDateInput, todayKey } from '../../common/date.util';
import { PaymentType, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney, parseMoney } from '../../common/money.util';
import { computeShare, PayRuleLike } from '../../common/pay-rule.util';
import { cleanName, validateName } from '../../common/text.util';
import {
  inHandByDefault,
  ItemPayment,
  LIMITS,
  ParsedItem,
  PAYMENT_ICON,
  paymentName,
  paymentsSummary,
  validateItem,
} from '../../modules/reports/report-parser';
import { Actor, ReportsService } from '../../modules/reports/reports.service';
import { SettingsService } from '../../modules/settings/settings.service';
import { UsersService } from '../../modules/users/users.service';
import { AssignmentsService } from '../../modules/vehicles/assignments.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { BotContext, BotConversation, ConvContext } from '../context';
import { ReportNotifyService } from '../report-notify.service';
import { esc, T } from '../texts/uz';
import { ReportViewsService } from '../views/report-views.service';
import { ReportListViewsService } from '../views/report-list-views.service';
import { CB } from '../callbacks';
import { View, VIEW_OPTS } from '../views/view';
import { ask, askChoice, askText, AskButton, chunk, confirm, external } from './helpers';

export const REPORT_CONV = {
  submit: 'submitReport',
  adminAdd: 'adminAddItems',
  editItem: 'editReportItem',
  customSplit: 'customSplit',
  pickDay: 'pickReportDay',
  filterRange: 'reportFilterRange',
} as const;

/** Bir martada saqlanadigan eng ko'p mashina */
const MAX_DRAFT = 40;

const BTN = {
  step: 'rep:step',
  undo: 'rep:undo',
  save: 'rep:save',
  confirm: 'rep:confirm',
  carDone: 'rep:cdone',
  undoPay: 'rep:pundo',
  dropCar: 'rep:cdrop',
  tip: 'rep:tip',
  back: 'rep:back',
  tip0: 'rep:tip0',
};

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface ReportInfo {
  reportId: string;
  vehicleName: string;
  date: string;
  crew: Array<{ id: string; name: string }>;
  payRules: PayRuleLike[];
}

@Injectable()
export class ReportConversations {
  constructor(
    private readonly reports: ReportsService,
    private readonly users: UsersService,
    private readonly vehicles: VehiclesService,
    private readonly assignments: AssignmentsService,
    private readonly settings: SettingsService,
    private readonly views: ReportViewsService,
    private readonly notify: ReportNotifyService,
    private readonly listViews: ReportListViewsService,
  ) {}

  register(composer: Composer<BotContext>): void {
    const add = (
      fn: (conv: BotConversation, ctx: ConvContext, ...args: string[]) => Promise<unknown>,
      id: string,
    ) => composer.use(createConversation<BotContext, ConvContext>(fn, id));
    add(this.submit, REPORT_CONV.submit);
    add(this.adminAdd, REPORT_CONV.adminAdd);
    add(this.editItem, REPORT_CONV.editItem);
    add(this.customSplit, REPORT_CONV.customSplit);
    add(this.pickDay, REPORT_CONV.pickDay);
    add(this.filterRange, REPORT_CONV.filterRange);
  }

  // ─────────────────────────── Xodim: hisobot topshirish ───────────────────────────

  private submit = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const dates = await external(conv, async () => this.reports.employeeEditableDates());
    if (!dates.ok) return ctx.reply(`❗️ ${dates.error}`);

    // yarim tundan keyin — kechagi kun uchunmi, bugungi uchunmi?
    let date = dates.value[0];
    if (dates.value.length > 1) {
      const [today, yesterday] = dates.value;
      date = await askChoice(conv, ctx, T.rep.chooseDay, [
        [
          { text: `Kecha (${formatDateShort(yesterday)})`, data: yesterday },
          { text: `Bugun (${formatDateShort(today)})`, data: today },
        ],
      ]);
    }

    const info = await external(conv, async () => {
      const vehicleId = await this.assignments.vehicleIdForEmployeeOnDate(actorId, date);
      if (!vehicleId) throw new DomainError(T.rep.noVehicle);
      const report = await this.reports.getOrCreate(vehicleId, date, actorId);
      const base = await this.reportInfo(String(report._id));
      // oldindan ko'rishdagi "har biriga" — hozirgi (botga kirgan) ekipaj bo'yicha
      const now = await this.assignments.crewForVehicleOnDate(vehicleId, date);
      const ids = new Set(now.map((c) => String(c._id)).concat(actorId));
      return { ...base, crew: base.crew.filter((c) => ids.has(c.id)) };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);

    const items = await this.collectItems(conv, ctx, info.value, { confirmSave: true });

    const r = await external(conv, async () => {
      const actor: Actor = { id: actorId, role: Role.Employee };
      const res = await this.reports.addItems(info.value.reportId, items, actor);
      await this.notify.submitted(res.report, actorId, items);
      return this.views.reportView(info.value.reportId, actor);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.rep.saved);
    await this.send(ctx, r.value);
  };

  // ─────────────────────────── Admin: hisobotga qo'shish ───────────────────────────

  private adminAdd = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    reportId: string,
  ) => {
    const info = await external(conv, async () => {
      const base = await this.reportInfo(reportId);
      // ekipaj — shu kungi biriktirishlar bo'yicha (hisobotdagilar ham)
      const report = await this.reports.getOrFail(reportId);
      const current = await this.assignments.crewForVehicleOnDate(report.vehicleId, report.date);
      const crew = [...base.crew];
      for (const c of current) {
        if (!crew.some((x) => x.id === String(c._id)))
          crew.push({ id: String(c._id), name: c.fullName });
      }
      return { ...base, crew };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    if (!info.value.crew.length) return ctx.reply(T.rep.noCrew);

    let collectedBy = info.value.crew[0].id;
    if (info.value.crew.length > 1) {
      collectedBy = await askChoice(
        conv,
        ctx,
        T.rep.askCollector,
        chunk(
          info.value.crew.map((c) => ({ text: c.name, data: c.id })),
          2,
        ),
      );
    }

    const items = await this.collectItems(conv, ctx, info.value, {});

    const r = await external(conv, async () => {
      const actor: Actor = { id: actorId, role: Role.Admin };
      const res = await this.reports.addItems(reportId, items, actor, { collectedBy });
      await this.notify.changed(res.report, actor, res.summary);
      return this.views.reportView(reportId, actor);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.rep.saved);
    await this.send(ctx, r.value);
  };

  /**
   * Mashinalarni yig'adi (saqlamaydi). Har mashina: nomi → summa + to'lov turi (bir necha marta).
   */
  private async collectItems(
    conv: BotConversation,
    ctx: ConvContext,
    info: ReportInfo,
    opts: { confirmSave?: boolean },
  ): Promise<ParsedItem[]> {
    const draft: ParsedItem[] = [];
    let notice = '';

    for (;;) {
      const full = draft.length >= MAX_DRAFT;
      const parts = [
        notice,
        `📝 <b>${esc(info.vehicleName)}</b> · ${formatDateKey(info.date)}`,
        draftText(draft, info.payRules, info.crew.length),
        full
          ? `❗️ ${T.rep.tooMany(MAX_DRAFT)}`
          : draft.length
            ? T.rep.askNextCar
            : T.rep.askFirstCar,
      ].filter(Boolean);

      const buttons: AskButton[][] = [];
      if (draft.length) {
        buttons.push([
          { text: T.rep.undo, data: BTN.undo },
          { text: T.rep.save(draft.length), data: BTN.save },
        ]);
      }

      const r = await ask(conv, ctx, parts.join('\n\n'), buttons, {
        blockEscape: draft.length ? T.rep.unsaved(draft.length) : undefined,
      });
      notice = '';

      if (r.type === 'button') {
        if (r.data === BTN.save) {
          if (!opts.confirmSave) return draft;
          // xodim: topshirishdan oldin yana bir bor tekshirish
          const ok = await askChoice(
            conv,
            ctx,
            T.rep.confirmSubmit(
              esc(info.vehicleName),
              formatDateKey(info.date),
              draftText(draft, info.payRules, info.crew.length, true),
            ),
            [
              [{ text: T.rep.confirmYes, data: BTN.confirm }],
              [{ text: T.rep.backToEdit, data: BTN.back }],
            ],
            { blockEscape: T.rep.unsaved(draft.length) },
          );
          if (ok === BTN.confirm) return draft;
          continue;
        }
        if (r.data === BTN.undo) draft.pop();
        continue;
      }

      // matn — yangi mashina nomi
      if (full) {
        notice = `❗️ ${T.rep.tooMany(MAX_DRAFT)}`;
        continue;
      }
      const nameErr = validateName(r.text, 1, LIMITS.carNameMax);
      if (nameErr) {
        notice = `❗️ ${esc(nameErr)}`;
        continue;
      }
      const item = await this.askCarPayments(conv, ctx, cleanName(r.text));
      notice = item
        ? T.rep.carAdded(esc(item.carName), formatMoney(item.washPrice))
        : T.rep.carDropped;
      if (item) draft.push(item);
    }
  }

  /**
   * Bitta mashinaning summalari: summa yoziladi → to'lov turi tugma bilan tanlanadi.
   * Bir necha marta: moyka puli turli usulda (naqd + karta ...), chivi alohida.
   * null — mashina bekor qilindi.
   */
  private async askCarPayments(
    conv: BotConversation,
    ctx: ConvContext,
    carName: string,
    current?: string,
  ): Promise<ParsedItem | null> {
    type Entry = { kind: 'wash'; p: ItemPayment } | { kind: 'tip'; amount: number };
    const entries: Entry[] = [];
    const block = T.rep.unsavedCar;
    let notice = '';

    const wash = () => entries.flatMap((e) => (e.kind === 'wash' ? [e.p] : []));
    const tipSum = () => entries.reduce((s, e) => s + (e.kind === 'tip' ? e.amount : 0), 0);

    for (;;) {
      const washSum = wash().reduce((s, p) => s + p.amount, 0);
      const lines = entries.map((e) =>
        e.kind === 'tip'
          ? `🎁 Chivi: <b>${formatMoney(e.amount)}</b>`
          : `${PAYMENT_ICON[e.p.method]} ${esc(capitalize(paymentName(e.p)))}: <b>${formatMoney(e.p.amount)}</b>`,
      );
      const parts = [
        notice,
        `🚗 <b>${esc(carName)}</b>`,
        current ?? '',
        lines.length
          ? `${lines.join('\n')}\n━━━━━━━━━━\n💰 Moyka: <b>${formatMoney(washSum)}</b> · 🎁 Chivi: <b>${formatMoney(tipSum())}</b>`
          : '',
        entries.length ? T.rep.askMoreAmount : T.rep.askAmount,
      ].filter(Boolean);
      const buttons: AskButton[][] = [];
      if (entries.length) {
        buttons.push([{ text: T.rep.carDone, data: BTN.carDone }]);
        buttons.push([{ text: T.rep.undoPayment, data: BTN.undoPay }]);
      }
      buttons.push([{ text: T.rep.dropCar, data: BTN.dropCar }]);

      const r = await ask(conv, ctx, parts.join('\n\n'), buttons, { blockEscape: block });
      notice = '';

      if (r.type === 'button') {
        if (r.data === BTN.dropCar) return null;
        if (r.data === BTN.undoPay) entries.pop();
        if (r.data === BTN.carDone) {
          const item: ParsedItem = {
            carName,
            washPrice: washSum,
            tip: tipSum(),
            payments: wash(),
            tipInHand: true,
          };
          const err = validateItem(item);
          if (!err) return item;
          notice = `❗️ ${esc(err)}`;
        }
        continue;
      }

      // matn — summa
      const amount = parseMoney(r.text);
      if (amount === null || amount <= 0) {
        notice = `❗️ ${T.rep.badMoney}`;
        continue;
      }
      if (amount > LIMITS.priceMax) {
        notice = `❗️ ${T.rep.badPrice}`;
        continue;
      }
      if (entries.length >= LIMITS.paymentsMax) {
        notice = `❗️ Ko'pi bilan ${LIMITS.paymentsMax} ta to'lov.`;
        continue;
      }

      const method = await askChoice(
        conv,
        ctx,
        T.rep.askPayType(formatMoney(amount)),
        [
          [
            { text: '💵 Naqd', data: PaymentType.Cash },
            { text: '💳 Karta', data: PaymentType.Card },
          ],
          [
            { text: '📱 Click', data: PaymentType.Click },
            { text: '📱 Payme', data: PaymentType.Payme },
          ],
          [
            { text: '🎁 Chivi', data: BTN.tip },
            { text: '✍️ Boshqa', data: PaymentType.Other },
          ],
        ],
        { blockEscape: block },
      );

      if (method === BTN.tip) {
        if (tipSum() + amount > LIMITS.tipMax) {
          notice = `❗️ ${T.rep.badTip}`;
          continue;
        }
        entries.push({ kind: 'tip', amount });
        continue;
      }
      if (method === PaymentType.Other) {
        const label = cleanName(
          (await askText(conv, ctx, T.rep.askOtherLabel, {
            validate: (t) => validateName(t, 1, LIMITS.labelMax),
            blockEscape: block,
          }))!,
        );
        const where = await askChoice(
          conv,
          ctx,
          T.rep.askOtherWhere(esc(label), formatMoney(amount)),
          [[{ text: T.rep.otherInHand, data: 'h:1' }], [{ text: T.rep.otherToFirm, data: 'h:0' }]],
          { blockEscape: block },
        );
        entries.push({
          kind: 'wash',
          p: { method: PaymentType.Other, label, amount, inHand: where === 'h:1' },
        });
        continue;
      }
      const m = method as PaymentType;
      entries.push({
        kind: 'wash',
        p: { method: m, label: null, amount, inHand: inHandByDefault(m) },
      });
    }
  }

  // ─────────────────────────── Qatorni tahrirlash ───────────────────────────

  private editItem = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    reportId: string,
    itemId: string,
    field: string,
  ) => {
    const cur = await external(conv, async () => {
      const user = await this.users.findById(actorId);
      const report = await this.reports.getOrFail(reportId);
      const item = report.items.find((i) => i._id.equals(itemId));
      if (!user || !item) throw new DomainError('Qator topilmadi.');
      await this.reports.assertCanEditItem(reportId, itemId, { id: actorId, role: user.role });
      return { role: user.role, carName: item.carName, washPrice: item.washPrice, tip: item.tip };
    });
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const actor: Actor = { id: actorId, role: cur.value.role };

    let patch: { carName?: string; payments?: ItemPayment[]; tip?: number };
    if (field === 'n') {
      const v = await askText(
        conv,
        ctx,
        `${T.rep.askCarName}\n\nHozirgi: <b>${esc(cur.value.carName)}</b>`,
        {
          validate: (t) => validateName(t, 1, LIMITS.carNameMax),
        },
      );
      patch = { carName: cleanName(v!) };
    } else {
      const item = await this.askCarPayments(
        conv,
        ctx,
        cur.value.carName,
        T.rep.editMoneyHint(formatMoney(cur.value.washPrice), formatMoney(cur.value.tip)),
      );
      if (!item) return ctx.reply(T.conv.cancelled);
      patch = { payments: item.payments, tip: item.tip };
    }

    const r = await external(conv, async () => {
      const res = await this.reports.updateItem(reportId, itemId, patch, actor);
      await this.notify.changed(res.report, actor, res.summary);
      return this.views.itemView(reportId, itemId, actor);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  // ─────────────────────────── Admin: ulushni qo'lda bo'lish ───────────────────────────

  private customSplit = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    reportId: string,
    itemId: string,
  ) => {
    const info = await external(conv, async () => {
      const report = await this.reports.getOrFail(reportId);
      const item = report.items.find((i) => i._id.equals(itemId));
      if (!item) throw new DomainError('Qator topilmadi.');
      return {
        crew: await this.views.crewList(reportId),
        total: item.totalShare,
        car: item.carName,
      };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { crew, total } = info.value;
    if (crew.length < 2) return ctx.reply(T.rep.oneCrew);

    const amounts: Array<{ employeeId: string; amount: number }> = [];
    let left = total;
    for (const member of crew.slice(0, -1)) {
      const raw = await askText(
        conv,
        ctx,
        T.rep.askSplitAmount(esc(member.name), formatMoney(left)),
        {
          validate: (t) => {
            const n = parseMoney(t);
            if (n === null) return T.rep.badMoney;
            return n > left ? T.rep.splitTooMuch(formatMoney(left)) : null;
          },
        },
      );
      const amount = parseMoney(raw!)!;
      amounts.push({ employeeId: member.id, amount });
      left -= amount;
    }
    const last = crew[crew.length - 1];
    amounts.push({ employeeId: last.id, amount: left });

    await confirm(
      conv,
      ctx,
      T.rep.splitSummary(
        amounts
          .map(
            (a) =>
              `• ${esc(crew.find((c) => c.id === a.employeeId)!.name)}: <b>${formatMoney(a.amount)}</b>`,
          )
          .join('\n'),
      ),
    );

    const r = await external(conv, async () => {
      const actor: Actor = { id: actorId, role: Role.Admin };
      const res = await this.reports.setSplit(reportId, itemId, { type: 'custom', amounts }, actor);
      await this.notify.changed(res.report, actor, res.summary);
      return this.views.itemView(reportId, itemId, actor);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  // ─────────────────────────── Admin: sana tanlash ───────────────────────────

  private pickDay = async (conv: BotConversation, ctx: ConvContext) => {
    const today = await external(conv, async () => todayKey());
    if (!today.ok) return;
    const raw = await askText(conv, ctx, T.rep.askDate, {
      validate: (t) => {
        const d = parseDateInput(t, today.value);
        if (!d) return T.emp.badDate;
        return d > today.value ? "Kelajakdagi sanani tanlab bo'lmaydi." : null;
      },
    });
    const date = parseDateInput(raw!, today.value)!;
    const v = await external(conv, () => this.views.dayView(date));
    if (v.ok) await this.send(ctx, v.value);
  };

  /** 📋 Hisobotlar filtri: ixtiyoriy davr (sanadan — sanagacha) */
  private filterRange = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const today = await external(conv, async () => todayKey());
    if (!today.ok) return;
    const back = { text: '⬅️ Orqaga', data: CB.rfShow };
    const validate = (t: string) => {
      const d = parseDateInput(t, today.value);
      if (!d) return T.emp.badDate;
      return d > today.value ? "Kelajakdagi sanani tanlab bo'lmaydi." : null;
    };
    const from = parseDateInput(
      (await askText(conv, ctx, T.rep.filterFrom, { validate, back }))!,
      today.value,
    )!;
    const toRaw = (await askText(conv, ctx, T.rep.filterTo(formatDateKey(from)), {
      back,
      extraButtons: [
        [{ text: `Bugungacha (${formatDateShort(today.value)})`, data: 'd:' + today.value }],
      ],
      validate: (t) => {
        const err = validate(t);
        if (err) return err;
        const d = parseDateInput(t, today.value)!;
        return d < from ? T.emp.beforeFrom : null;
      },
    }))!;
    const to = toRaw.startsWith('d:') ? toRaw.slice(2) : parseDateInput(toRaw, today.value)!;
    const v = await external(conv, async () => {
      await this.listViews.patchState(actorId, { preset: 'range', from, to, page: 0 });
      return this.listViews.listView(actorId);
    });
    if (v.ok) await this.send(ctx, v.value);
  };

  // ─────────────────────────── Yordamchi ───────────────────────────

  private async reportInfo(reportId: string): Promise<ReportInfo> {
    const report = await this.reports.getOrFail(reportId);
    const [vehicle, crew, settings] = await Promise.all([
      this.vehicles.findById(report.vehicleId),
      this.views.crewList(reportId),
      this.settings.get(),
    ]);
    return {
      reportId,
      vehicleName: vehicle?.name ?? '?',
      date: report.date,
      crew,
      payRules: settings.payRules.map((r) => ({ maxPrice: r.maxPrice, share: r.share })),
    };
  }

  private async send(ctx: ConvContext, v: View) {
    await ctx.reply(v.text, { ...VIEW_OPTS, reply_markup: v.reply_markup });
  }
}

function validatePrice(t: string): string | null {
  const n = parseMoney(t);
  if (n === null) return T.rep.badMoney;
  return n < LIMITS.priceMin || n > LIMITS.priceMax ? T.rep.badPrice : null;
}

function validateTip(t: string): string | null {
  const n = parseMoney(t);
  if (n === null) return T.rep.badMoney;
  return n < 0 || n > LIMITS.tipMax ? T.rep.badTip : null;
}

/** Saqlanmagan mashinalar ro'yxati (ulush taxminiy — saqlashda aniq hisoblanadi) */
function draftText(
  draft: ParsedItem[],
  rules: PayRuleLike[],
  crewSize: number,
  bare = false,
): string {
  if (!draft.length) return '';
  const lines = draft.map(
    (it, i) =>
      `${i + 1}. <b>${esc(it.carName)}</b> — ${formatMoney(it.washPrice)}` +
      (it.tip ? ` + 🎁${formatMoney(it.tip)}` : '') +
      ` · ${esc(paymentsSummary(it.payments, formatMoney))}`,
  );
  const sum = draft.reduce((s, i) => s + i.washPrice, 0);
  const tips = draft.reduce((s, i) => s + i.tip, 0);
  const share = draft.reduce((s, i) => s + computeShare(i.washPrice, rules), 0);
  const perPerson =
    crewSize > 1 ? ` (har biriga ~${formatMoney(Math.floor(share / crewSize))})` : '';
  return (
    (bare ? '' : `🕐 <b>Saqlanmagan (${draft.length} ta):</b>\n`) +
    `${lines.join('\n')}\n` +
    `Jami: ${formatMoney(sum)}` +
    (tips ? ` · 🎁 ${formatMoney(tips)}` : '') +
    ` · ulush ${formatMoney(share)}${perPerson}`
  );
}
