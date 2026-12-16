import { Injectable } from '@nestjs/common';
import { InlineKeyboard } from 'grammy';
import { formatDateShort, formatPeriod, Period, todayKey } from '../../common/date.util';
import { formatMoney } from '../../common/money.util';
import { StatsService } from '../../modules/stats/stats.service';
import { CB } from '../callbacks';
import { esc, T } from '../texts/uz';
import { View, view } from './view';

const PRESETS: Array<[string, string]> = [
  ['today', 'Bugun'],
  ['yesterday', 'Kecha'],
  ['week', 'Shu hafta'],
  ['lastweek', "O'tgan hafta"],
  ['month', 'Shu oy'],
  ['lastmonth', "O'tgan oy"],
];

@Injectable()
export class StatsViewsService {
  constructor(private readonly stats: StatsService) {}

  menu(): View {
    const kb = new InlineKeyboard();
    PRESETS.forEach(([key, label], i) => {
      kb.text(label, CB.statsPreset(key));
      if (i % 2 === 1) kb.row();
    });
    kb.text('📅 Oraliqni tanlash', CB.statsPick);
    return view(T.stats.choose, kb);
  }

  async overview(p: Period): Promise<View> {
    const ov = await this.stats.overview(p);
    const t = ov.totals;
    const lines = [
      `📊 <b>Statistika</b> · ${formatPeriod(p)}` + (ov.days > 1 ? ` (${ov.days} kun)` : ''),
      '',
      `🚗 Yuvilgan mashinalar: <b>${t.cars}</b>`,
      `💰 Moyka daromadi: <b>${formatMoney(t.wash)}</b>`,
      `🎁 Chivi (xodimlarniki): ${formatMoney(t.tip)}`,
      `💵 Naqd ${formatMoney(t.cash)} · 💳 Karta/Click ${formatMoney(t.card)}`,
      '',
      `📥 Boshqa kirim: ${formatMoney(ov.otherIncome)}`,
      `📤 Xarajatlar: ${formatMoney(ov.expenses)}`,
      ...ov.expensesByCategory.map((c) => `     • ${esc(c.name)}: ${formatMoney(c.amount)}`),
      `👷 Xodimlar ulushi: ${formatMoney(t.share)}`,
      '',
      `📈 <b>Sof foyda: ${formatMoney(ov.netProfit)}</b>`,
      '<i>= moyka + boshqa kirim − xarajatlar − ulushlar</i>',
    ];
    if (ov.advances || ov.salaries) {
      lines.push('', `💸 Berilgan avans: ${formatMoney(ov.advances)} · ish haqi: ${formatMoney(ov.salaries)}`);
    }
    const worked = ov.daily.filter((d) => d.cars > 0);
    if (worked.length > 1) {
      const best = worked.reduce((a, b) => (b.wash > a.wash ? b : a));
      lines.push(
        '',
        `📅 Kunlik o'rtacha: ${Math.round(t.cars / worked.length)} ta · ${formatMoney(Math.round(t.wash / worked.length))}`,
        `🏆 Eng yaxshi kun: ${formatDateShort(best.date)} — ${best.cars} ta · ${formatMoney(best.wash)}`,
      );
    }

    const kb = new InlineKeyboard()
      .text('🚐 Mashinalar', CB.statsVehicles(p))
      .text('👷 Xodimlar', CB.statsEmployees(p))
      .row()
      .text('📎 Excel yuklab olish', CB.statsExcel(p))
      .row()
      .text('⬅️ Orqaga', CB.statsMenu);
    return view(lines.join('\n'), kb);
  }

  async vehicles(p: Period): Promise<View> {
    const ov = await this.stats.overview(p);
    const lines = [`🚐 <b>Mashinalar</b> · ${formatPeriod(p)}`, ''];
    for (const v of ov.vehicles) {
      lines.push(
        `<b>${esc(v.name)}</b>`,
        `   🚗 ${v.cars} ta · 💰 ${formatMoney(v.wash)} · 🎁 ${formatMoney(v.tip)}`,
        `   📤 xarajat ${formatMoney(v.expenses)} · 👷 ulush ${formatMoney(v.share)}`,
        `   📈 foyda <b>${formatMoney(v.profit)}</b>`,
        '',
      );
    }
    if (!ov.vehicles.length) lines.push("<i>Ma'lumot yo'q.</i>");
    lines.push('<i>Foyda = moyka − mashina xarajatlari − ulushlar</i>');
    return view(lines.join('\n'), this.back(p));
  }

  async employees(p: Period): Promise<View> {
    const ov = await this.stats.overview(p);
    const lines = [`👷 <b>Xodimlar</b> · ${formatPeriod(p)}`, ''];
    const shown = ov.employees.filter(
      (e) => e.isActive || e.share || e.tip || e.advances || e.salaries,
    );
    for (const e of shown) {
      lines.push(
        `<b>${esc(e.name)}</b>${e.isActive ? '' : ' 🚫'}`,
        `   🚗 ${e.cars} ta · 👷 ulush <b>${formatMoney(e.share)}</b> · 🎁 ${formatMoney(e.tip)}`,
      );
      const extra: string[] = [];
      if (e.cashCollected) extra.push(`💵 naqd oldi ${formatMoney(e.cashCollected)}`);
      if (e.advances) extra.push(`avans ${formatMoney(e.advances)}`);
      if (e.salaries) extra.push(`ish haqi ${formatMoney(e.salaries)}`);
      if (extra.length) lines.push(`   ${extra.join(' · ')}`);
      lines.push('');
    }
    if (!shown.length) lines.push("<i>Ma'lumot yo'q.</i>");
    return view(lines.join('\n'), this.back(p));
  }

  /** Bugungi kungacha cheklangan davr */
  clamp(p: Period): Period {
    const today = todayKey();
    return { from: p.from, to: p.to > today ? today : p.to };
  }

  private back(p: Period) {
    return new InlineKeyboard()
      .text('📎 Excel', CB.statsExcel(p))
      .text('⬅️ Orqaga', CB.statsOverview(p));
  }
}
