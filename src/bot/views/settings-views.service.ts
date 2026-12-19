import { Injectable } from '@nestjs/common';
import { InlineKeyboard } from 'grammy';
import { CategoryKind } from '../../common/enums';
import { formatMoney } from '../../common/money.util';
import { computeShare, sortRules } from '../../common/pay-rule.util';
import { CategoriesService } from '../../modules/categories/categories.service';
import { SettingsService } from '../../modules/settings/settings.service';
import { CB } from '../callbacks';
import { View, view } from './view';

@Injectable()
export class SettingsViewsService {
  constructor(
    private readonly settings: SettingsService,
    private readonly categories: CategoriesService,
  ) {}

  async menu(): Promise<View> {
    const s = await this.settings.get();
    const off = "<i>o'chirilgan</i>";
    const lines = [
      '⚙️ <b>Sozlamalar</b>',
      '',
      '👷 <b>Ulush qoidalari</b> (bitta mashina uchun):',
      ...describeRules(s.payRules).map((l) => `   • ${l}`),
      '',
      `⏰ 1-eslatma xodimlarga: <b>${s.reportReminderTime ?? off}</b>`,
      `⏰ 2-eslatma (topshirmaganlarga): <b>${s.secondReminderTime ?? off}</b>`,
      `📊 Kunlik xulosa adminga: <b>${s.adminDailySummaryTime ?? off}</b>`,
      `🔗 Taklif havolasi muddati: ${s.inviteTtlDays} kun`,
    ];
    const kb = new InlineKeyboard()
      .text("👷 Ulush qoidalari", CB.setRules)
      .row()
      .text('⏰ 1-eslatma', CB.setTime('r1'))
      .text('⏰ 2-eslatma', CB.setTime('r2'))
      .text('📊 Xulosa', CB.setTime('sum'))
      .row()
      .text('📤 Chiqim kategoriyalari', CB.catList('e'))
      .row()
      .text('📥 Kirim kategoriyalari', CB.catList('i'));
    return view(lines.join('\n'), kb);
  }

  /** 👷 Ulush qoidalari ro'yxati — har bir qoida tugma */
  async rulesView(): Promise<View> {
    const rules = sortRules((await this.settings.get()).payRules);
    const lines = [
      '👷 <b>Ulush qoidalari</b>',
      '',
      "Ekipaj har bir yuvilgan mashina uchun ulush oladi. Ulush mashina narxiga qarab belgilanadi:",
      '',
      ...rules.map((r, i) => `${i + 1}. ${rangeLabel(rules, i)} → <b>${formatMoney(r.share)}</b>`),
    ];
    const ex = exampleLine(rules);
    if (ex) lines.push('', ex);
    lines.push(
      '',
      "O'zgartirish uchun qoidani tanlang 👇",
      "<i>⚠️ O'zgarish faqat bundan keyin kiritiladigan mashinalarga ta'sir qiladi.</i>",
    );
    const kb = new InlineKeyboard();
    rules.forEach((r, i) => kb.text(`✏️ ${rangeLabel(rules, i, false)} → ${formatMoney(r.share)}`, CB.setRule(i)).row());
    kb.text("➕ Narx chegarasi qo'shish", CB.setRuleAdd).row();
    kb.text('⬅️ Orqaga', CB.setMenu);
    return view(lines.join('\n'), kb);
  }

  /** Bitta qoida kartochkasi */
  async ruleCard(i: number, opts: { confirmDelete?: boolean } = {}): Promise<View> {
    const rules = sortRules((await this.settings.get()).payRules);
    const r = rules[i];
    if (!r) return this.rulesView();
    const label = rangeLabel(rules, i);
    const isLast = r.maxPrice === null;
    const lines = [
      `👷 <b>Qoida:</b> ${label} → <b>${formatMoney(r.share)}</b>`,
      '',
      isLast && i === 0
        ? `Har qanday narxdagi mashina uchun ekipajga <b>${formatMoney(r.share)}</b> ulush.`
        : `Narxi ${label} bo'lgan har bir mashina uchun ekipajga <b>${formatMoney(r.share)}</b> ulush.`,
    ];
    if (isLast && i > 0) {
      lines.push('', "<i>Bu oxirgi qoida — undan qimmat hamma mashinalar shu ulushni oladi. Chegarasi oldingi qoidaga bog'liq.</i>");
    }
    const kb = new InlineKeyboard();
    if (opts.confirmDelete) {
      const next = rules[i + 1];
      lines.push('', `🗑 <b>Shu qoidani o'chirasizmi?</b>`);
      if (next) lines.push(`Keyin bu narxdagi mashinalarga keyingi qoida (<b>${formatMoney(next.share)}</b>) qo'llanadi.`);
      kb.text("✅ Ha, o'chirish", CB.setRuleDelOk(i)).text("⬅️ Yo'q", CB.setRule(i));
      return view(lines.join('\n'), kb);
    }
    kb.text("💰 Ulushni o'zgartirish", CB.setRuleShare(i)).row();
    if (!isLast) {
      kb.text("📏 Narx chegarasini o'zgartirish", CB.setRuleMax(i)).row();
      kb.text("🗑 O'chirish", CB.setRuleDel(i)).row();
    }
    kb.text('⬅️ Orqaga', CB.setRules);
    return view(lines.join('\n'), kb);
  }

  async categoryList(kind: CategoryKind): Promise<View> {
    const list = await this.categories.listAll(kind);
    const isExpense = kind === CategoryKind.Expense;
    const lines = [
      `${isExpense ? '📤 <b>Chiqim' : '📥 <b>Kirim'} kategoriyalari</b>`,
      '',
      '✅ faol · 🚫 yashirilgan' + (isExpense ? "\n👷 xodim ⛽ Xarajat menyusida ko'radi · 🔒 faqat admin" : ''),
      '',
      'Holatini o\'zgartirish uchun tugmani bosing.',
    ];
    const kb = new InlineKeyboard();
    for (const c of list) {
      kb.text(`${c.isActive ? '✅' : '🚫'} ${c.name}`, CB.catActive(String(c._id)));
      if (isExpense) kb.text(c.availableForEmployee ? '👷 xodim ham' : '🔒 faqat admin', CB.catEmployee(String(c._id)));
      kb.row();
    }
    kb.text("➕ Qo'shish", CB.catAdd(isExpense ? 'e' : 'i')).text('⬅️ Orqaga', CB.setMenu);
    return view(lines.join('\n'), kb);
  }
}

type Rule = { maxPrice: number | null; share: number };

/** [{200000→80000},{null→90000}] → ["200 000 gacha → 80 000", "200 000 dan qimmat → 90 000"] */
export function describeRules(rules: Rule[]): string[] {
  const sorted = sortRules(rules);
  return sorted.map((r, i) => `${rangeLabel(sorted, i)} → <b>${formatMoney(r.share)}</b>`);
}

/**
 * Qoidaning narx oralig'i (qoidalar tartiblangan bo'lishi kerak):
 * "200 000 gacha", "200 000 dan 300 000 gacha", "300 000 dan qimmat", "har qanday narx"
 */
export function rangeLabel(rules: Rule[], i: number, full = true): string {
  const r = rules[i];
  const prev = i > 0 ? rules[i - 1].maxPrice : null;
  if (r.maxPrice === null) return prev === null ? 'har qanday narx' : `${formatMoney(prev)} dan qimmat`;
  if (prev !== null && full) return `${formatMoney(prev)} dan ${formatMoney(r.maxPrice)} gacha`;
  return `${formatMoney(r.maxPrice)} gacha`;
}

/** "Masalan: 150 000 lik mashina → 80 000, 250 000 lik → 90 000" */
function exampleLine(rules: Rule[]): string | null {
  if (rules.length < 2) return null;
  const first = rules[0];
  const a = Math.max(Math.round((first.maxPrice! * 0.75) / 10_000) * 10_000, 10_000);
  const b = rules[rules.length - 2].maxPrice! + 50_000;
  return (
    `Masalan: ${formatMoney(a)} lik mashina → ${formatMoney(computeShare(a, rules))}, ` +
    `${formatMoney(b)} lik → ${formatMoney(computeShare(b, rules))}.`
  );
}
