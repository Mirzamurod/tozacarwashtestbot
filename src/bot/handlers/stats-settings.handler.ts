import { Injectable, Logger } from '@nestjs/common';
import { Composer, InputFile } from 'grammy';
import { formatPeriod, periodOf, PeriodKey } from '../../common/date.util';
import { CategoryKind } from '../../common/enums';
import { CategoriesService } from '../../modules/categories/categories.service';
import { ExportService } from '../../modules/stats/export.service';
import { CB, CBR, dateFromCb } from '../callbacks';
import { BotContext } from '../context';
import { SETTINGS_CONV } from '../conversations/settings.conversations';
import { BTN, T } from '../texts/uz';
import { SettingsViewsService } from '../views/settings-views.service';
import { StatsViewsService } from '../views/stats-views.service';
import { action, enterConversation, show } from './ui';

/** 📊 Statistika va ⚙️ Sozlamalar (faqat admin) */
@Injectable()
export class StatsSettingsHandler {
  private readonly logger = new Logger(StatsSettingsHandler.name);

  constructor(
    private readonly statsViews: StatsViewsService,
    private readonly settingsViews: SettingsViewsService,
    private readonly exporter: ExportService,
    private readonly categories: CategoriesService,
  ) {}

  register(admin: Composer<BotContext>): void {
    // ─── Statistika ───
    admin.hears(BTN.stats, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.statsViews.menu());
    });
    admin.callbackQuery(CB.statsMenu, action((ctx) => show(ctx, this.statsViews.menu())));
    admin.callbackQuery(CB.statsPick, (ctx) => enterConversation(ctx, SETTINGS_CONV.statsRange));
    admin.callbackQuery(
      CBR.statsPreset,
      action((ctx) => show(ctx, this.statsViews.overview(periodOf(ctx.match![1] as PeriodKey)))),
    );
    admin.callbackQuery(CBR.statsPeriod, async (ctx) => {
      const [, kind, from, to] = ctx.match;
      const p = { from: dateFromCb(from), to: dateFromCb(to) };
      if (kind === 'x') return this.sendExcel(ctx, p);
      const v =
        kind === 'v' ? this.statsViews.vehicles(p) : kind === 'e' ? this.statsViews.employees(p) : this.statsViews.overview(p);
      await action((c) => show(c, v))(ctx);
    });

    // ─── Sozlamalar ───
    admin.hears(BTN.settings, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.settingsViews.menu());
    });
    admin.callbackQuery(CB.setMenu, action((ctx) => show(ctx, this.settingsViews.menu())));
    admin.callbackQuery(CB.setRules, (ctx) => enterConversation(ctx, SETTINGS_CONV.payRules));
    admin.callbackQuery(CBR.setTime, (ctx) => enterConversation(ctx, SETTINGS_CONV.time, ctx.match[1]));
    admin.callbackQuery(
      CBR.catList,
      action((ctx) => show(ctx, this.settingsViews.categoryList(kindOf(ctx.match![1])))),
    );
    admin.callbackQuery(CBR.catAdd, (ctx) => enterConversation(ctx, SETTINGS_CONV.addCategory, ctx.match[1]));
    admin.callbackQuery(
      CBR.catActive,
      action(async (ctx) => {
        const c = await this.categories.toggle(ctx.match![1], 'isActive', ctx.user!._id);
        await show(ctx, this.settingsViews.categoryList(c.kind));
      }),
    );
    admin.callbackQuery(
      CBR.catEmployee,
      action(async (ctx) => {
        const c = await this.categories.toggle(ctx.match![1], 'availableForEmployee', ctx.user!._id);
        await show(ctx, this.settingsViews.categoryList(c.kind));
      }),
    );
  }

  private async sendExcel(ctx: BotContext, p: { from: string; to: string }) {
    await ctx.answerCallbackQuery({ text: T.stats.preparing }).catch(() => {});
    await ctx.replyWithChatAction('upload_document').catch(() => {});
    const started = Date.now();
    const buffer = await this.exporter.build(p);
    await ctx.replyWithDocument(new InputFile(buffer, this.exporter.fileName(p)), {
      caption: T.stats.excelCaption(formatPeriod(p)),
    });
    this.logger.log(`Excel ${this.exporter.fileName(p)}: ${buffer.length} bayt, ${Date.now() - started} ms`);
  }
}

function kindOf(code: string): CategoryKind {
  return code === 'i' ? CategoryKind.Income : CategoryKind.Expense;
}
