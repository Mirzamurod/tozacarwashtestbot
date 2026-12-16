import { Injectable } from '@nestjs/common';
import { InlineKeyboard } from 'grammy';
import { CategoryKind } from '../../common/enums';
import { formatMoney } from '../../common/money.util';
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

/** [{200000→80000},{null→90000}] → ["200 000 gacha → 80 000", "undan qimmat → 90 000"] */
export function describeRules(rules: Array<{ maxPrice: number | null; share: number }>): string[] {
  return rules.map((r, i) => {
    if (r.maxPrice !== null) return `${formatMoney(r.maxPrice)} gacha → <b>${formatMoney(r.share)}</b>`;
    return `${i === 0 ? 'har qanday narx' : 'undan qimmat'} → <b>${formatMoney(r.share)}</b>`;
  });
}

/** Qoidalarni tahrirlash uchun matn ko'rinishi */
export function rulesToText(rules: Array<{ maxPrice: number | null; share: number }>): string {
  return rules.map((r) => `${r.maxPrice === null ? '*' : r.maxPrice} ${r.share}`).join('\n');
}
