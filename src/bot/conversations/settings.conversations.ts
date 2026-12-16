import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { diffDays, parseDateInput, parseTimeInput, todayKey } from '../../common/date.util';
import { CategoryKind } from '../../common/enums';
import { parseMoney } from '../../common/money.util';
import { parsePayRulesText } from '../../common/pay-rule.util';
import { cleanName, validateName } from '../../common/text.util';
import { CategoriesService } from '../../modules/categories/categories.service';
import { SettingsService, TimeSetting, validatePayRules } from '../../modules/settings/settings.service';
import { BotContext, BotConversation, ConvContext } from '../context';
import { esc, T } from '../texts/uz';
import { rulesToText, SettingsViewsService } from '../views/settings-views.service';
import { StatsViewsService } from '../views/stats-views.service';
import { View, VIEW_OPTS } from '../views/view';
import { askText, external } from './helpers';

export const SETTINGS_CONV = {
  statsRange: 'statsRange',
  payRules: 'editPayRules',
  time: 'editTime',
  addCategory: 'addCategory',
} as const;

const TIME_KEY: Record<string, { key: TimeSetting; title: string }> = {
  r1: { key: 'reportReminderTime', title: '1-eslatma (xodimlarga)' },
  r2: { key: 'secondReminderTime', title: '2-eslatma (topshirmaganlarga)' },
  sum: { key: 'adminDailySummaryTime', title: 'Kunlik xulosa (adminga)' },
};

const OFF = 'set:off';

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
    add(this.payRules, SETTINGS_CONV.payRules);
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
    const from = parseDateInput((await askText(conv, ctx, T.stats.askFrom, { validate }))!, today.value)!;
    const to = parseDateInput(
      (await askText(conv, ctx, T.stats.askTo, {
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

  private payRules = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const cur = await external(conv, async () => rulesToText((await this.settings.get()).payRules));
    if (!cur.ok) return;
    const raw = await askText(conv, ctx, `${T.set.askRules}\n\n${T.set.current(esc(cur.value))}`, {
      validate: (t) => {
        const r = parsePayRulesText(t, parseMoney);
        if ('badLine' in r) return T.set.badRule(r.badLine);
        try {
          validatePayRules(r.rules);
          return null;
        } catch (err) {
          return (err as { userMessage?: string }).userMessage ?? "Qoidalar noto'g'ri.";
        }
      },
    });
    const parsed = parsePayRulesText(raw!, parseMoney) as { rules: Array<{ maxPrice: number | null; share: number }> };
    const r = await external(conv, async () => {
      await this.settings.setPayRules(parsed.rules, actorId);
      return this.settingsViews.menu();
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.conv.done);
    await this.send(ctx, r.value);
  };

  private time = async (conv: BotConversation, ctx: ConvContext, actorId: string, which: string) => {
    const meta = TIME_KEY[which];
    if (!meta) return;
    const cur = await external(conv, async () => (await this.settings.get())[meta.key]);
    if (!cur.ok) return;
    const raw = await askText(conv, ctx, T.set.askTime(meta.title, cur.value ?? "o'chirilgan"), {
      extraButtons: [[{ text: T.set.timeOff, data: OFF }]],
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
