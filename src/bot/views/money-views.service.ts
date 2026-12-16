import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InlineKeyboard } from 'grammy';
import { Model, Types } from 'mongoose';
import { formatDateShort, periodOf } from '../../common/date.util';
import { LedgerStatus, LedgerType, MoneyMethod, OpeningKind, PaidFrom, Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney } from '../../common/money.util';
import { Category, LedgerEntry, User, Vehicle } from '../../database/schemas';
import { BalanceService, ByMethod, EmployeeBalance, employeeOf } from '../../modules/ledger/balance.service';
import { LedgerService, METHOD_LABEL, TYPE_LABEL } from '../../modules/ledger/ledger.service';
import { Actor } from '../../modules/reports/reports.service';
import { StatsService } from '../../modules/stats/stats.service';
import { CB } from '../callbacks';
import { esc } from '../texts/uz';
import { View, view } from './view';

const PAGE = 10;

export const TYPE_ICON: Record<LedgerType, string> = {
  [LedgerType.Handover]: '💵',
  [LedgerType.TipHandover]: '🎁',
  [LedgerType.Income]: '📥',
  [LedgerType.Expense]: '📤',
  [LedgerType.Advance]: '💸',
  [LedgerType.Salary]: '💼',
  [LedgerType.TipPayout]: '🎁',
  [LedgerType.Opening]: '🏁',
};

const STATUS_ICON: Record<LedgerStatus, string> = {
  [LedgerStatus.Pending]: '⏳ ',
  [LedgerStatus.Confirmed]: '',
  [LedgerStatus.Rejected]: '❌ ',
};

export const sm = (b: ByMethod) =>
  `${formatMoney(b.cash + b.card)}  <i>(💵 ${formatMoney(b.cash)} · 💳 ${formatMoney(b.card)})</i>`;

type Lean = LedgerEntry & { _id: Types.ObjectId };

@Injectable()
export class MoneyViewsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Category.name) private readonly categories: Model<Category>,
    @InjectModel(Vehicle.name) private readonly vehicles: Model<Vehicle>,
    private readonly balances: BalanceService,
    private readonly ledger: LedgerService,
    private readonly stats: StatsService,
  ) {}

  // ─────────────────────────── Kassa (admin) ───────────────────────────

  async kassa(): Promise<View> {
    const [s, employees, pending] = await Promise.all([
      this.balances.snapshot(),
      this.users.find({ role: Role.Employee }).sort({ isActive: -1, fullName: 1 }).lean(),
      this.ledger.pendingGroups(),
    ]);
    const lines = [
      '💰 <b>Kassa</b> (admindagi pul)',
      '',
      `Jami: <b>${sm(s.kassa)}</b>`,
      `🏢 Chivisiz (firma puli): <b>${sm(s.chivisiz)}</b>`,
      `🎁 Chivi (xodimlarniki): ${sm(s.chivi)}`,
    ];

    const hand: string[] = [];
    const tips: string[] = [];
    const owed: string[] = [];
    let handTotal = 0;
    const kb = new InlineKeyboard();
    for (const e of employees) {
      const b = employeeOf(s, e._id);
      const any = b.hand || b.tipInHand || b.tipHeldTotal || b.owed;
      // faol bo'lmagan yoki botga hali kirmagan (pul harakati yo'q) xodim ko'rsatilmaydi
      if ((!e.isActive || !e.telegramId) && !any) continue;
      const name = esc(e.fullName);
      if (b.hand || b.tipInHand) {
        handTotal += Math.max(0, b.hand);
        hand.push(
          b.hand < 0
            ? `   ${name} — ⚠️ ortiqcha topshirgan ${formatMoney(-b.hand)}`
            : `   ${name} — ${formatMoney(b.hand)}` + (b.tipInHand ? ` <i>(+ chivi ${formatMoney(b.tipInHand)})</i>` : ''),
        );
      }
      if (b.tipHeldTotal) tips.push(`   ${name} — ${formatMoney(b.tipHeldTotal)}`);
      if (b.owed) owed.push(`   ${name} — ${formatMoney(b.owed)}`);
    }

    lines.push('', `👷 <b>Xodimlar qo'lidagi firma puli: ${formatMoney(handTotal)}</b>`, ...(hand.length ? hand : ['   —']));
    if (tips.length) lines.push('', '🎁 <b>Admindagi chivi:</b>', ...tips);
    if (owed.length) lines.push('', '💼 <b>Ish haqi qoldig\'i</b> (firma xodimga qarz):', ...owed);
    if (pending.length) lines.push('', `⏳ Tasdiqlanmagan topshirishlar: <b>${pending.length} ta</b>`);

    if (pending.length) kb.text(`⏳ Tasdiqlash (${pending.length})`, CB.pendingList).row();
    kb.text('💵 Xodimdan pul oldim', CB.kassaReceive).row();
    kb.text('📜 Yozuvlar', CB.ledgerList('all', 0)).text("🏁 Boshlang'ich qoldiq", CB.openings);
    return view(lines.join('\n'), kb);
  }

  async pendingList(): Promise<View> {
    const groups = await this.ledger.pendingGroups();
    if (!groups.length) {
      return view('✅ Tasdiqlanmagan topshirishlar yo\'q.', new InlineKeyboard().text('⬅️ Orqaga', CB.kassa));
    }
    const names = await this.nameMap(groups.map((g) => g.employeeId));
    const lines = ['⏳ <b>Tasdiqlanmagan topshirishlar</b>', ''];
    const kb = new InlineKeyboard();
    groups.forEach((g, i) => {
      lines.push(`${i + 1}. ${esc(names.get(String(g.employeeId)) ?? '?')} — ${handoverText(g)}`);
      kb.text(`✅ ${i + 1}`, CB.handoverOk(g.groupId)).text(`❌ ${i + 1}`, CB.handoverNo(g.groupId)).row();
    });
    kb.text('⬅️ Orqaga', CB.kassa);
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Xodim balansi ───────────────────────────

  /** viewer = admin → boshqaruv tugmalari; xodim → o'z hisobi */
  async employeeBalance(employeeId: string, viewer: Actor): Promise<View> {
    const e = await this.users.findOne({ _id: new Types.ObjectId(employeeId), role: Role.Employee }).lean();
    if (!e) throw new DomainError('Xodim topilmadi.');
    const isAdmin = viewer.role === Role.Admin;
    if (!isAdmin && viewer.id !== employeeId) throw new DomainError("Ruxsat yo'q.");

    const [s, week] = await Promise.all([this.balances.snapshot(), this.stats.overview(periodOf('week'))]);
    const b = employeeOf(s, employeeId);
    const w = week.employees.find((x) => x.id === employeeId);
    const lines = [
      isAdmin ? `👷 <b>${esc(e.fullName)}</b>${e.isActive ? '' : ' 🚫'}` : `👛 <b>Mening hisobim</b>`,
      '',
      ...balanceLines(b, isAdmin),
    ];
    if (w && w.cars) lines.push('', `📅 Shu hafta: ${w.cars} ta mashina · ulush ${formatMoney(w.share)} · chivi ${formatMoney(w.tip)}`);

    const kb = new InlineKeyboard();
    if (isAdmin) {
      kb.text('💸 Avans', CB.empAdvance(employeeId)).text('💼 Ish haqi / chivi', CB.empPayout(employeeId)).row();
      kb.text('📜 Yozuvlar', CB.ledgerList(employeeId, 0)).text('⬅️ Orqaga', CB.empView(employeeId));
    } else {
      kb.text('📜 Tarixim', CB.ledgerList('me', 0));
    }
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Yozuvlar ───────────────────────────

  async ledgerList(scope: string, page: number, viewer: Actor): Promise<View> {
    const employeeId = scope === 'me' ? viewer.id : scope === 'all' ? undefined : scope;
    if (viewer.role !== Role.Admin && employeeId !== viewer.id) throw new DomainError("Ruxsat yo'q.");
    const [rows, total] = await Promise.all([
      this.ledger.list({ employeeId, limit: PAGE, skip: page * PAGE }),
      this.ledger.count({ employeeId }),
    ]);
    const maps = await this.maps(rows as Lean[]);
    const title = scope === 'me' ? '📜 <b>Tarixim</b>' : employeeId ? `📜 <b>${esc(maps.names.get(employeeId) ?? (await this.nameMap([employeeId])).get(employeeId) ?? '')}</b> — yozuvlar` : '📜 <b>Barcha yozuvlar</b>';
    const lines = [title, ''];
    if (scope === 'me') {
      lines.push(
        "<i>Bu yerda pul harakatlaringiz chiqadi: adminga bergan pulingiz, xarajatlaringiz, olgan avans va oyligingiz. Kunlik hisobotlar bu yerga kirmaydi.</i>",
        '',
      );
    }
    if (!rows.length) lines.push("<i>Hozircha yozuv yo'q.</i>");
    const kb = new InlineKeyboard();
    rows.forEach((r, i) => {
      const no = page * PAGE + i + 1;
      lines.push(`${no}. ${this.line(r as Lean, maps, !employeeId)}`);
      kb.text(String(no), CB.ledgerView(String(r._id), scope));
      if ((i + 1) % 5 === 0) kb.row();
    });
    kb.row();
    if (page > 0) kb.text('⬅️', CB.ledgerList(scope, page - 1));
    if ((page + 1) * PAGE < total) kb.text('➡️', CB.ledgerList(scope, page + 1));
    kb.row();
    if (scope === 'all') kb.text('⬅️ Orqaga', CB.kassa);
    else if (scope !== 'me') kb.text('⬅️ Orqaga', CB.empBalance(scope));
    if (rows.length) lines.push('', '<i>Batafsil ko\'rish uchun raqamni bosing.</i>');
    return view(lines.join('\n'), kb);
  }

  async entryView(id: string, viewer: Actor, opts: { confirmDelete?: boolean; scope?: string } = {}): Promise<View> {
    const e = (await this.ledger.findById(id)) as Lean | null;
    if (!e) throw new DomainError("Yozuv topilmadi yoki o'chirilgan.");
    const isAdmin = viewer.role === Role.Admin;
    if (!isAdmin && String(e.employeeId) !== viewer.id) throw new DomainError("Ruxsat yo'q.");
    const maps = await this.maps([e]);
    const name = (oid: Types.ObjectId | null) => (oid ? esc(maps.names.get(String(oid)) ?? '?') : '—');
    const lines = [
      `${TYPE_ICON[e.type]} <b>${TYPE_LABEL[e.type]}</b>${e.status !== LedgerStatus.Confirmed ? ` ${STATUS_ICON[e.status]}${e.status === LedgerStatus.Pending ? 'tasdiqlanmagan' : 'rad etilgan'}` : ''}`,
      '',
      `💰 Summa: <b>${formatMoney(e.amount)}</b> (${METHOD_LABEL[e.method]})`,
    ];
    if (e.categoryId) lines.push(`🏷 Kategoriya: ${esc(maps.cats.get(String(e.categoryId)) ?? '?')}`);
    if (e.employeeId) lines.push(`👷 Xodim: ${name(e.employeeId)}`);
    if (e.type === LedgerType.Expense) {
      lines.push(`👛 Kimning pulidan: ${e.paidFrom === PaidFrom.EmployeeCash ? 'xodim qo\'lidagi puldan' : 'kassadan'}`);
    }
    if (e.vehicleId) lines.push(`🚐 Mashina: ${esc(maps.vehicles.get(String(e.vehicleId)) ?? '?')}`);
    if (e.note) lines.push(`📝 Izoh: ${esc(e.note)}`);
    lines.push('', `🕒 ${formatDateShort(e.date)} · kiritdi: ${name(e.createdBy)}`);
    if (e.updatedBy) lines.push(`✏️ O'zgartirdi: ${name(e.updatedBy)}`);

    const kb = new InlineKeyboard();
    if (isAdmin && e.type !== LedgerType.Opening && e.status !== LedgerStatus.Rejected) {
      if (opts.confirmDelete) {
        lines.push('', "🗑 <b>Rostdan o'chirasizmi?</b> Balanslar qayta hisoblanadi.");
        kb.text("✅ Ha, o'chirish", CB.ledgerDelYes(id)).text("⬅️ Yo'q", CB.ledgerView(id, opts.scope));
        return view(lines.join('\n'), kb);
      }
      kb.text('✏️ Summa', CB.ledgerAmount(id)).text('📝 Izoh', CB.ledgerNote(id)).text("🗑 O'chirish", CB.ledgerDel(id)).row();
    }
    const back = isAdmin ? (opts.scope && opts.scope !== 'me' ? opts.scope : 'all') : 'me';
    kb.text('⬅️ Orqaga', CB.ledgerList(back, 0));
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Boshlang'ich qoldiqlar ───────────────────────────

  async openings(): Promise<View> {
    const rows = (await this.ledger.listOpenings()) as Lean[];
    const names = await this.nameMap(rows.map((r) => r.employeeId).filter((x): x is Types.ObjectId => !!x));
    const kassa = (m: MoneyMethod) =>
      rows.find((r) => r.openingKind === OpeningKind.Kassa && r.method === m)?.amount ?? 0;
    const lines = [
      "🏁 <b>Boshlang'ich qoldiqlar</b> (ixtiyoriy)",
      '',
      "Bot ishga tushgunga qadar bo'lgan pullar. Bir marta kiritiladi, keyin o'zgartirish mumkin.",
      '',
      `💰 Kassa: 💵 ${formatMoney(kassa(MoneyMethod.Cash))} · 💳 ${formatMoney(kassa(MoneyMethod.Card))}`,
      "<i>Kassa qoldig'iga admindagi xodimlar chivisi ham kiradi.</i>",
    ];
    const byEmp = new Map<string, string[]>();
    const LABEL: Partial<Record<OpeningKind, string>> = {
      [OpeningKind.EmployeeHand]: "qo'lida",
      [OpeningKind.EmployeeSalary]: 'ish haqi qarzi',
      [OpeningKind.EmployeeTip]: 'admindagi chivi',
    };
    for (const r of rows) {
      if (!r.employeeId) continue;
      const k = String(r.employeeId);
      if (!byEmp.has(k)) byEmp.set(k, []);
      byEmp.get(k)!.push(`${LABEL[r.openingKind!]} ${formatMoney(r.amount)}`);
    }
    if (byEmp.size) {
      lines.push('', '👷 <b>Xodimlar:</b>');
      for (const [k, v] of byEmp) lines.push(`   ${esc(names.get(k) ?? '?')} — ${v.join(' · ')}`);
    }
    const kb = new InlineKeyboard()
      .text('💵 Kassa naqd', CB.openingKassa('cash'))
      .text('💳 Kassa karta', CB.openingKassa('card'))
      .row()
      .text('👷 Xodim qoldiqlari', CB.openingEmployee)
      .row()
      .text('⬅️ Orqaga', CB.kassa);
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Yordamchi ───────────────────────────

  line(r: Lean, maps: Awaited<ReturnType<MoneyViewsService['maps']>>, withName: boolean): string {
    const parts = [`${STATUS_ICON[r.status]}${formatDateShort(r.date)}`, `${TYPE_ICON[r.type]} ${TYPE_LABEL[r.type]}`];
    if (r.categoryId) parts.push(esc(maps.cats.get(String(r.categoryId)) ?? ''));
    parts.push(`<b>${formatMoney(r.amount)}</b>${r.method === MoneyMethod.Card ? ' 💳' : ''}`);
    if (withName && r.employeeId) parts.push(esc(maps.names.get(String(r.employeeId)) ?? ''));
    if (r.type === LedgerType.Expense && r.paidFrom === PaidFrom.EmployeeCash) parts.push("<i>qo'lidan</i>");
    return parts.join(' · ');
  }

  async maps(rows: Lean[]) {
    const ids = (pick: (r: Lean) => Types.ObjectId | null) => rows.map(pick).filter((x): x is Types.ObjectId => !!x);
    const [names, cats, vehicles] = await Promise.all([
      this.nameMap([...ids((r) => r.employeeId), ...ids((r) => r.createdBy), ...ids((r) => r.updatedBy)]),
      this.categories.find({ _id: { $in: ids((r) => r.categoryId) } }).select('name').lean(),
      this.vehicles.find({ _id: { $in: ids((r) => r.vehicleId) } }).select('name').lean(),
    ]);
    return {
      names,
      cats: new Map(cats.map((c) => [String(c._id), c.name])),
      vehicles: new Map(vehicles.map((v) => [String(v._id), v.name])),
    };
  }

  async nameMap(ids: Array<Types.ObjectId | string>): Promise<Map<string, string>> {
    const users = await this.users.find({ _id: { $in: ids.map((i) => new Types.ObjectId(String(i))) } }).select('fullName').lean();
    return new Map(users.map((u) => [String(u._id), u.fullName]));
  }
}

export function handoverText(g: { wash: number; tip: number; method: MoneyMethod }): string {
  const parts: string[] = [];
  if (g.wash) parts.push(`moyka puli <b>${formatMoney(g.wash)}</b>`);
  if (g.tip) parts.push(`chivi <b>${formatMoney(g.tip)}</b>`);
  return `${parts.join(' + ')} (${g.method === MoneyMethod.Card ? '💳 kartaga' : '💵 naqd'})`;
}

export function balanceLines(b: EmployeeBalance, forAdmin: boolean): string[] {
  const you = forAdmin ? "Qo'lida" : "Qo'limda";
  const lines = [
    b.hand >= 0
      ? `💵 ${you}gi firma puli: <b>${formatMoney(b.hand)}</b>`
      : `💵 ${you}gi firma puli: <b>0</b>\n⚠️ Ortiqcha topshirilgan: <b>${formatMoney(-b.hand)}</b> <i>(hisobot keyin tuzatilgan — keyingi yig'ilgan puldan ayiriladi)</i>`,
    `🎁 ${you}gi chivi: <b>${formatMoney(b.tipInHand)}</b>`,
    `🎁 Admindagi chivi: <b>${formatMoney(b.tipHeldTotal)}</b>`,
  ];
  if (b.pendingWash || b.pendingTip) {
    lines.push(`⏳ Tasdiqlanmagan topshirish: ${formatMoney(b.pendingWash + b.pendingTip)}`);
  }
  lines.push(
    '',
    '💼 <b>Ish haqi</b>',
    `   Hisoblangan ulush: ${formatMoney(b.earned)}`,
  );
  if (b.openingOwed) lines.push(`   Boshlang'ich qoldiq: ${formatMoney(b.openingOwed)}`);
  lines.push(
    `   Avans: −${formatMoney(b.advances)}`,
    `   Berilgan ish haqi: −${formatMoney(b.salaries)}`,
    `   <b>Qoldiq: ${formatMoney(b.owed)}</b>`,
  );
  return lines;
}
