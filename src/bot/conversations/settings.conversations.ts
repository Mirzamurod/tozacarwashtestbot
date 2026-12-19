import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { diffDays, parseDateInput, parseTimeInput, todayKey } from '../../common/date.util';
import { CategoryKind } from '../../common/enums';
import { formatMoney, parseMoney } from '../../common/money.util';
import { sortRules } from '../../common/pay-rule.util';
import { cleanName, validateName } from '../../common/text.util';
import { CategoriesService } from '../../modules/categories/categories.service';
import { SettingsService, TimeSetting } from '../../modules/settings/settings.service';
import { CB } from '../callbacks';
import { BotContext, BotConversation, ConvContext } from '../context';
import { T } from '../texts/uz';
import { describeRules, rangeLabel, SettingsViewsService } from '../views/settings-views.service';
import { StatsViewsService } from '../views/stats-views.service';
import { View, VIEW_OPTS } from '../views/view';
import { askText, confirm, external } from './helpers';

export const SETTINGS_CONV = {
  statsRange: 'statsRange',
  ruleShare: 'editRuleShare',
  ruleMax: 'editRuleMax',
  ruleAdd: 'addPayRule',
  time: 'editTime',
  addCategory: 'addCategory',
} as const;

const TIME_KEY: Record<string, { key: TimeSetting; title: string }> = {
  r1: { key: 'reportReminderTime', title: '1-eslatma (xodimlarga)' },
  r2: { key: 'secondReminderTime', title: '2-eslatma (topshirmaganlarga)' },
  sum: { key: 'adminDailySummaryTime', title: 'Kunlik xulosa (adminga)' },
};

const OFF = 'set:off';
const BACK = '⬅️ Orqaga';

type Rule = { maxPrice: number | null; share: number };

function validateAmount(t: string): string | null {
  const n = parseMoney(t);
  return n && n > 0 ? null : T.set.badAmount;
}

/** Narx chegarasi: musbat va boshqa qoidada yo'q */
function validateLimit(t: string, others: Rule[]): string | null {
  const n = parseMoney(t);
  if (!n || n <= 0) return T.set.badAmount;
  return others.some((r) => r.maxPrice === n) ? T.set.limitExists : null;
}

@Injectable()
export class SettingsConversations {
  constructor(
    private readonly settings: SettingsService,
    private readonly categories: CategoriesService,
    private readonly settingsViews: SettingsViewsService,
    private readonly statsViews: StatsViewsService,
  ) {}

  register(composer: Composer<BotContext>): void {
    const add = (fn: (conv: BotConversation, ctx: ConvContext, ...args: string[]) => Promise<unknown>, id: string) =>
      composer.use(createConversation<BotContext, ConvContext>(fn, id));
    add(this.statsRange, SETTINGS_CONV.statsRange);
    add(this.ruleShare, SETTINGS_CONV.ruleShare);
    add(this.ruleMax, SETTINGS_CONV.ruleMax);
    add(this.ruleAdd, SETTINGS_CONV.ruleAdd);
    add(this.time, SETTINGS_CONV.time);
    add(this.addCategory, SETTINGS_CONV.addCategory);
  }

  /** Statistika uchun ixtiyoriy oraliq */
  private statsRange = async (conv: BotConversation, ctx: ConvContext) => {
    const today = await external(conv, async () => todayKey());
    if (!today.ok) return;
    const validate = (t: string) => {
      const d = parseDateInput(t, today.value);
      if (!d) return T.emp.badDate;
      return d > today.value ? T.stats.future : null;
    };
    const from = parseDateInput((await askText(conv, ctx, T.stats.askFrom, { validate, back: { text: BACK, data: CB.statsMenu } }))!, today.value)!;
    const to = parseDateInput(
      (await askText(conv, ctx, T.stats.askTo, {
        back: { text: BACK, data: CB.statsMenu },
        validate: (t) => {
          const err = validate(t);
          if (err) return err;
          const d = parseDateInput(t, today.value)!;
          if (d < from) return T.emp.beforeFrom;
          return diffDays(from, d) > 365 ? T.stats.tooLong : null;
        },
      }))!,
      today.value,
    )!;
    const v = await external(conv, () => this.statsViews.overview({ from, to }));
    if (v.ok) await this.send(ctx, v.value);
  };

  /** Qoidalar (tartiblangan, JSON) — suhbat ichida faqat external orqali */
  private loadRules(conv: BotConversation) {
    return external(conv, async () =>
      sortRules((await this.settings.get()).payRules).map((r) => ({ maxPrice: r.maxPrice, share: r.share })),
    );
  }

  /** Qoidalarni saqlab, "Saqlandi" + yangi ro'yxatni yuboradi */
  private async saveRules(conv: BotConversation, ctx: ConvContext, actorId: string, rules: Rule[]) {
    const r = await external(conv, async () => {
      await this.settings.setPayRules(sortRules(rules), actorId);
      return this.settingsViews.rulesView();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  }

  /** 💰 Bitta qoidaning ulush summasini o'zgartirish */
  private ruleShare = async (conv: BotConversation, ctx: ConvContext, actorId: string, idx: string) => {
    const i = Number(idx);
    const cur = await this.loadRules(conv);
    if (!cur.ok) return;
    const rule = cur.value[i];
    if (!rule) return this.sendRules(conv, ctx);
    const label = rangeLabel(cur.value, i);
    const raw = await askText(conv, ctx, T.set.askShare(label, formatMoney(rule.share)), {
      back: { text: BACK, data: CB.setRule(i) },
      validate: validateAmount,
    });
    const share = parseMoney(raw!)!;
    if (share === rule.share) {
      await ctx.reply(T.conv.noChange);
      return this.sendRules(conv, ctx);
    }
    await confirm(conv, ctx, T.conv.confirmChange(`Ulush (${label})`, formatMoney(rule.share), formatMoney(share)));
    const fresh = await this.loadRules(conv);
    if (!fresh.ok) return;
    const target = fresh.value.find((r) => r.maxPrice === rule.maxPrice);
    if (!target) return ctx.reply(T.set.ruleGone);
    target.share = share;
    await this.saveRules(conv, ctx, actorId, fresh.value);
  };

  /** 📏 Qoidaning narx chegarasini o'zgartirish */
  private ruleMax = async (conv: BotConversation, ctx: ConvContext, actorId: string, idx: string) => {
    const i = Number(idx);
    const cur = await this.loadRules(conv);
    if (!cur.ok) return;
    const rule = cur.value[i];
    if (!rule || rule.maxPrice === null) return this.sendRules(conv, ctx);
    const others = cur.value.filter((r, k) => k !== i);
    const raw = await askText(conv, ctx, T.set.askMax(formatMoney(rule.maxPrice), formatMoney(rule.share)), {
      back: { text: BACK, data: CB.setRule(i) },
      validate: (t) => validateLimit(t, others),
    });
    const maxPrice = parseMoney(raw!)!;
    if (maxPrice === rule.maxPrice) {
      await ctx.reply(T.conv.noChange);
      return this.sendRules(conv, ctx);
    }
    await confirm(
      conv,
      ctx,
      T.conv.confirmChange('Narx chegarasi', `${formatMoney(rule.maxPrice)} gacha`, `${formatMoney(maxPrice)} gacha`),
    );
    const fresh = await this.loadRules(conv);
    if (!fresh.ok) return;
    const target = fresh.value.find((r) => r.maxPrice === rule.maxPrice);
    if (!target) return ctx.reply(T.set.ruleGone);
    if (fresh.value.some((r) => r !== target && r.maxPrice === maxPrice)) return ctx.reply(`❗️ ${T.set.limitExists}`);
    target.maxPrice = maxPrice;
    await this.saveRules(conv, ctx, actorId, fresh.value);
  };

  /** ➕ Yangi narx chegarasi (qoida) qo'shish */
  private ruleAdd = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const cur = await this.loadRules(conv);
    if (!cur.ok) return;
    const rawMax = await askText(conv, ctx, T.set.askNewLimit, {
      back: { text: BACK, data: CB.setRules },
      validate: (t) => validateLimit(t, cur.value),
    });
    const maxPrice = parseMoney(rawMax!)!;
    const preview = sortRules([...cur.value, { maxPrice, share: 0 }]);
    const pos = preview.findIndex((r) => r.maxPrice === maxPrice);
    const label = rangeLabel(preview, pos);
    const rawShare = await askText(conv, ctx, T.set.askNewShare(label), {
      back: { text: BACK, data: CB.setRules },
      validate: validateAmount,
    });
    const share = parseMoney(rawShare!)!;
    preview[pos].share = share;
    await confirm(conv, ctx, T.set.confirmRules(describeRules(preview).map((l) => `• ${l}`).join('\n')));
    const fresh = await this.loadRules(conv);
    if (!fresh.ok) return;
    if (fresh.value.some((r) => r.maxPrice === maxPrice)) return ctx.reply(`❗️ ${T.set.limitExists}`);
    await this.saveRules(conv, ctx, actorId, [...fresh.value, { maxPrice, share }]);
  };

  private async sendRules(conv: BotConversation, ctx: ConvContext) {
    const v = await external(conv, () => this.settingsViews.rulesView());
    if (v.ok) await this.send(ctx, v.value);
  }

  private time = async (conv: BotConversation, ctx: ConvContext, actorId: string, which: string) => {
    const meta = TIME_KEY[which];
    if (!meta) return;
    const cur = await external(conv, async () => (await this.settings.get())[meta.key]);
    if (!cur.ok) return;
    const raw = await askText(conv, ctx, T.set.askTime(meta.title, cur.value ?? "o'chirilgan"), {
      extraButtons: [[{ text: T.set.timeOff, data: OFF }]],
      back: { text: BACK, data: CB.setMenu },
      validate: (t) => (parseTimeInput(t) ? null : T.set.badTime),
    });
    const value = raw === OFF ? null : parseTimeInput(raw!);
    const r = await external(conv, async () => {
      await this.settings.setTime(meta.key, value, actorId);
      return this.settingsViews.menu();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  private addCategory = async (conv: BotConversation, ctx: ConvContext, actorId: string, kindCode: string) => {
    const kind = kindCode === 'i' ? CategoryKind.Income : CategoryKind.Expense;
    const name = cleanName(
      (await askText(conv, ctx, T.set.askCategory(kind === CategoryKind.Income ? 'kirim' : 'chiqim'), {
        back: { text: BACK, data: CB.catList(kindCode === 'i' ? 'i' : 'e') },
        validate: (t) => validateName(t, 2, 30),
      }))!,
    );
    const r = await external(conv, async () => {
      await this.categories.create(name, kind, actorId);
      return this.settingsViews.categoryList(kind);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  private async send(ctx: ConvContext, v: View) {
    await ctx.reply(v.text, { ...VIEW_OPTS, reply_markup: v.reply_markup });
  }
}
