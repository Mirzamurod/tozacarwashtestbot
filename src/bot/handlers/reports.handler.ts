import { Injectable } from '@nestjs/common';
import { Composer, InputFile } from 'grammy';
import { todayKey } from '../../common/date.util';
import { Role } from '../../common/enums';
import { Actor, ReportsService } from '../../modules/reports/reports.service';
import { CB, CBR, dateFromCb } from '../callbacks';
import { BotContext } from '../context';
import { REPORT_CONV } from '../conversations/report.conversations';
import { ReportNotifyService } from '../report-notify.service';
import { BTN, T } from '../texts/uz';
import { ReportViewsService } from '../views/report-views.service';
import { action, enterConversation, enterFromCard, show } from './ui';
import { ReportListViewsService } from '../views/report-list-views.service';
import { ExportService } from '../../modules/stats/export.service';
import { describePeriod, FilterPreset } from '../../modules/reports/report-filter';

const actorOf = (ctx: BotContext): Actor => ({ id: String(ctx.user!._id), role: ctx.user!.role });

/**
 * Kunlik hisobotlar.
 * - registerCommon: admin ham, xodim ham (ruxsatlar servisda tekshiriladi)
 * - registerAdmin: faqat admin
 */
@Injectable()
export class ReportsHandler {
  constructor(
    private readonly reports: ReportsService,
    private readonly views: ReportViewsService,
    private readonly notify: ReportNotifyService,
    private readonly list: ReportListViewsService,
    private readonly exporter: ExportService,
  ) {}

  registerCommon(pm: Composer<BotContext>): void {
    // xodim: 📝 Hisobot topshirish
    pm.filter((ctx) => ctx.user?.role === Role.Employee).hears(BTN.submitReport, (ctx) =>
      enterConversation(ctx, REPORT_CONV.submit),
    );

    // eslatmadagi tugma
    pm.callbackQuery(CB.repStart, (ctx) =>
      ctx.user!.role === Role.Employee
        ? enterConversation(ctx, REPORT_CONV.submit)
        : ctx.answerCallbackQuery(),
    );

    pm.callbackQuery(
      CBR.repView,
      action((ctx) =>
        show(
          ctx,
          this.views.reportView(ctx.match![1], actorOf(ctx), {
            from: ctx.match![2] as 'h' | undefined,
          }),
        ),
      ),
    );
    pm.callbackQuery(
      CBR.repItem,
      action((ctx) =>
        show(
          ctx,
          this.views.itemView(ctx.match![1], ctx.match![2], actorOf(ctx), {
            from: ctx.match![3] as 'h' | undefined,
          }),
        ),
      ),
    );
    pm.callbackQuery(CBR.repEdit, (ctx) => {
      const [, field, rid, iid] = ctx.match;
      return enterConversation(ctx, REPORT_CONV.editItem, rid, iid, field);
    });
    pm.callbackQuery(
      CBR.repDel,
      action((ctx) =>
        show(
          ctx,
          this.views.itemView(ctx.match![1], ctx.match![2], actorOf(ctx), { confirmDelete: true }),
        ),
      ),
    );
    pm.callbackQuery(
      CBR.repDelYes,
      action(async (ctx) => {
        const [, rid, iid] = ctx.match!;
        const actor = actorOf(ctx);
        const res = await this.reports.removeItem(rid, iid, actor);
        await this.notify.changed(res.report, actor, res.summary);
        await show(ctx, this.views.reportView(rid, actor));
      }, "🗑 O'chirildi"),
    );
    pm.callbackQuery(CBR.repAdd, (ctx) =>
      ctx.user!.role === Role.Admin
        ? enterConversation(ctx, REPORT_CONV.adminAdd, ctx.match[1])
        : enterConversation(ctx, REPORT_CONV.submit),
    );
  }

  registerAdmin(admin: Composer<BotContext>): void {
    // ─── 📋 Hisobotlar: filtr + kunlar ro'yxati ───
    const uid = (ctx: BotContext) => String(ctx.user!._id);
    const listAfter = (fn: (ctx: BotContext) => Promise<unknown>) =>
      action(async (ctx) => {
        await fn(ctx);
        await show(ctx, this.list.listView(uid(ctx)));
      });
    admin.hears(BTN.reports, async (ctx) => {
      await ctx.conversation.exitAll();
      await this.list.patchState(uid(ctx), { page: 0 });
      await show(ctx, this.list.listView(uid(ctx)));
    });
    admin.callbackQuery(
      CB.rfShow,
      listAfter(async () => {}),
    );
    admin.callbackQuery(
      CBR.rfPreset,
      listAfter((ctx) =>
        this.list.patchState(uid(ctx), { preset: ctx.match![1] as FilterPreset, page: 0 }),
      ),
    );
    admin.callbackQuery(CB.rfRange, (ctx) => enterFromCard(ctx, REPORT_CONV.filterRange));
    admin.callbackQuery(
      CB.rfVehicleMenu,
      action((ctx) => show(ctx, this.list.vehiclePicker(uid(ctx)))),
    );
    admin.callbackQuery(
      CB.rfEmployeeMenu,
      action((ctx) => show(ctx, this.list.employeePicker(uid(ctx)))),
    );
    admin.callbackQuery(
      CBR.rfVehicle,
      listAfter((ctx) =>
        this.list.patchState(uid(ctx), {
          vehicleId: ctx.match![1] === 'all' ? null : ctx.match![1],
          page: 0,
        }),
      ),
    );
    admin.callbackQuery(
      CBR.rfEmployee,
      listAfter((ctx) =>
        this.list.patchState(uid(ctx), {
          employeeId: ctx.match![1] === 'all' ? null : ctx.match![1],
          page: 0,
        }),
      ),
    );
    admin.callbackQuery(
      CBR.rfPage,
      listAfter((ctx) => this.list.patchState(uid(ctx), { page: Number(ctx.match![1]) })),
    );
    admin.callbackQuery(CB.rfNoop, (ctx) => ctx.answerCallbackQuery());
    admin.callbackQuery(CB.rfExcel, async (ctx) => {
      await ctx.answerCallbackQuery({ text: T.rep.excelPreparing }).catch(() => {});
      await ctx.replyWithChatAction('upload_document').catch(() => {});
      const d = await this.list.load(uid(ctx));
      if (!d.totals.cars) return;
      const buffer = await this.exporter.buildReports({
        period: d.period,
        reports: d.reports,
        vehicleName: d.vehicleName,
        vehicleId: d.state.vehicleId ?? null,
        employeeName: d.employeeName,
        employeeId: d.state.employeeId ?? null,
        totals: d.totals,
        employee: d.employee,
      });
      const what = [describePeriod(d.state, d.period), d.vehicleName, d.employeeName]
        .filter(Boolean)
        .join(' · ');
      await ctx.replyWithDocument(new InputFile(buffer, this.exporter.reportsFileName(d.period)), {
        caption: T.rep.excelCaption(what),
      });
    });
    admin.callbackQuery(
      CBR.day,
      action((ctx) => show(ctx, this.views.dayView(dateFromCb(ctx.match![1])))),
    );
    admin.callbackQuery(CB.dayPick, (ctx) => enterConversation(ctx, REPORT_CONV.pickDay));
    admin.callbackQuery(
      CBR.repNew,
      action(async (ctx) => {
        const report = await this.reports.getOrCreate(
          ctx.match![1],
          dateFromCb(ctx.match![2]),
          ctx.user!._id,
        );
        await show(ctx, this.views.reportView(String(report._id), actorOf(ctx)));
      }),
    );
    admin.callbackQuery(
      CBR.repHistory,
      action((ctx) => show(ctx, this.views.historyView(ctx.match![1]))),
    );
    admin.callbackQuery(
      CBR.vehHistory,
      action((ctx) => show(ctx, this.views.vehicleHistory(ctx.match![1]))),
    );

    // ulush bo'linishi
    admin.callbackQuery(
      CBR.repSplit,
      action((ctx) =>
        show(ctx, this.views.splitPicker(ctx.match![1], ctx.match![2], actorOf(ctx))),
      ),
    );
    admin.callbackQuery(
      CBR.repSplitEqual,
      action(async (ctx) => {
        const [, rid, iid] = ctx.match!;
        await this.mutateAndShowItem(ctx, rid, iid, () =>
          this.reports.setSplit(rid, iid, { type: 'equal' }, actorOf(ctx)),
        );
      }, '✅ Saqlandi'),
    );
    admin.callbackQuery(
      CBR.repSplitOne,
      action(async (ctx) => {
        const [, rid, iid, n] = ctx.match!;
        const member = (await this.views.crewList(rid))[Number(n)];
        if (!member) return show(ctx, this.views.itemView(rid, iid, actorOf(ctx)));
        await this.mutateAndShowItem(ctx, rid, iid, () =>
          this.reports.setSplit(rid, iid, { type: 'single', employeeId: member.id }, actorOf(ctx)),
        );
      }, '✅ Saqlandi'),
    );
    admin.callbackQuery(CBR.repSplitCustom, (ctx) =>
      enterConversation(ctx, REPORT_CONV.customSplit, ctx.match[1], ctx.match[2]),
    );

    // pulni kim oldi
    admin.callbackQuery(
      CBR.repCollector,
      action((ctx) =>
        show(ctx, this.views.collectorPicker(ctx.match![1], ctx.match![2], actorOf(ctx))),
      ),
    );
    admin.callbackQuery(
      CBR.repCollectorSet,
      action(async (ctx) => {
        const [, rid, iid, n] = ctx.match!;
        const member = (await this.views.crewList(rid))[Number(n)];
        if (!member) return show(ctx, this.views.itemView(rid, iid, actorOf(ctx)));
        await this.mutateAndShowItem(ctx, rid, iid, () =>
          this.reports.setCollector(rid, iid, member.id, actorOf(ctx)),
        );
      }, '✅ Saqlandi'),
    );
  }

  private async mutateAndShowItem(
    ctx: BotContext,
    rid: string,
    iid: string,
    fn: () => ReturnType<ReportsService['setCollector']>,
  ) {
    const res = await fn();
    await this.notify.changed(res.report, actorOf(ctx), res.summary);
    await show(ctx, this.views.itemView(rid, iid, actorOf(ctx)));
  }
}
