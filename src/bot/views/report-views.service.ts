import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InlineKeyboard } from 'grammy';
import { Model, Types } from 'mongoose';
import { addDays, formatDateKey, formatDateShort, formatDateTime, todayKey } from '../../common/date.util';
import { Role } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { formatMoney } from '../../common/money.util';
import { DailyReport, ReportItem, User } from '../../database/schemas';
import { PAYMENT_ICON, paymentName, paymentsSummary } from '../../modules/reports/report-parser';
import { Actor, ReportsService } from '../../modules/reports/reports.service';
import { AssignmentsService } from '../../modules/vehicles/assignments.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB } from '../callbacks';
import { esc } from '../texts/uz';
import { View, view } from './view';


/** Telegram xabar limiti 4096 — zaxira bilan */
const MAX_TEXT = 3800;

type Names = Map<string, string>;

@Injectable()
export class ReportViewsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly reports: ReportsService,
    private readonly vehicles: VehiclesService,
    private readonly assignments: AssignmentsService,
  ) {}

  // ─────────────────────────── Hisobot ───────────────────────────

  async reportView(reportId: string, viewer: Actor, opts: { from?: 'h' } = {}): Promise<View> {
    const r = (await this.reports.getOrFail(reportId)).toObject();
    this.assertCanView(r, viewer);
    const [names, vehicle] = await Promise.all([this.namesFor(r), this.vehicles.findById(r.vehicleId)]);
    const n = (id: Types.ObjectId) => esc(names.get(String(id)) ?? '?');
    const isAdmin = viewer.role === Role.Admin;
    const rid = String(r._id);

    const head = [
      `📅 Sana: <b>${formatDateKey(r.date)}</b>`,
      `🚐 Mashina: <b>${esc(vehicle?.name ?? '?')}</b>${vehicle?.plateNumber ? ` • ${esc(vehicle.plateNumber)}` : ''}`,
      `👷 Ekipaj: ${r.crew.length ? r.crew.map(n).join(', ') : "<i>yo'q</i>"}`,
    ];
    if (r.submittedBy.length) head.push(`✅ Topshirdi: ${r.submittedBy.map(n).join(', ')}`);

    const itemLines: string[] = [];
    r.items.forEach((it, i) => {
      let line =
        `${i + 1}. <b>${esc(it.carName)}</b> — ${formatMoney(it.washPrice)}` +
        (it.tip ? ` + 🎁${formatMoney(it.tip)}` : '') +
        ` · ${esc(paymentsSummary(it.payments, formatMoney))}`;
      const details: string[] = [];
      if (isAdmin || r.crew.length > 1) details.push(`✍️ ${n(it.createdBy)}`);
      if (!it.collectedBy.equals(it.createdBy)) details.push(`💵 ${n(it.collectedBy)} oldi`);
      if (it.sharesEditedByAdmin) {
        details.push(`👥 ${it.shares.map((s) => `${n(s.employeeId)} ${formatMoney(s.amount)}`).join(', ')}`);
      }
      if (details.length) line += `\n     <i>${details.join(' · ')}</i>`;
      itemLines.push(line);
    });

    const t = r.totals;
    const perEmployee = sumByEmployee(r.items);
    const foot = r.items.length
      ? [
          '━━━━━━━━━━━━',
          `🚗 Mashinalar: <b>${t.cars}</b>`,
          `💰 Moyka: <b>${formatMoney(t.washSum)}</b>`,
          `🎁 Chivi: <b>${formatMoney(t.tipSum)}</b>`,
          `💵 Qo'lda (naqd): ${formatMoney(t.cashSum)} · 🏢 Firmaga: ${formatMoney(t.cardSum)}`,
          `👷 Ulush: <b>${formatMoney(t.shareSum)}</b>` +
            (perEmployee.length > 1 ? ` (${perEmployee.map((e) => `${n(e.id)} ${formatMoney(e.share)}`).join(', ')})` : ''),
        ]
      : ['', "<i>Hali mashina kiritilmagan.</i>"];

    const text = fitText(head.join('\n') + '\n', itemLines, '\n' + foot.join('\n'));

    const kb = new InlineKeyboard();
    const editable = r.items
      .map((it, i) => ({ it, no: i + 1 }))
      .filter(({ it }) => isAdmin || this.reports.canEmployeeEdit(r, it, viewer));
    editable.forEach(({ it, no }, i) => {
      kb.text(`✏️ ${no}`, CB.repItem(rid, String(it._id), opts.from));
      if ((i + 1) % 5 === 0) kb.row();
    });
    if (editable.length) kb.row();
    const canAdd = isAdmin || this.reports.employeeEditableDates().includes(r.date);
    if (canAdd) kb.text("➕ Mashina qo'shish", CB.repAdd(rid)).row();
    if (isAdmin) {
      kb.text("📜 O'zgarishlar", CB.repHistory(rid)).row();
      // tarixdan kelgan bo'lsa — tarixga, aks holda shu kun ro'yxatiga
      if (opts.from === 'h') kb.text('⬅️ Orqaga', CB.vehHistory(String(r.vehicleId)));
      else kb.text(`⬅️ Orqaga (${formatDateShort(r.date)})`, CB.day(r.date));
    }
    return view(text, kb);
  }

  async itemView(
    reportId: string,
    itemId: string,
    viewer: Actor,
    opts: { confirmDelete?: boolean; from?: 'h' } = {},
  ) {
    const r = (await this.reports.getOrFail(reportId)).toObject();
    this.assertCanView(r, viewer);
    const no = r.items.findIndex((i) => i._id.equals(itemId)) + 1;
    const it = r.items[no - 1];
    const rid = String(r._id);
    if (!it) return this.reportView(rid, viewer, { from: opts.from });

    const [names, vehicle] = await Promise.all([this.namesFor(r), this.vehicles.findById(r.vehicleId)]);
    const n = (id: Types.ObjectId) => esc(names.get(String(id)) ?? '?');
    const isAdmin = viewer.role === Role.Admin;
    const canEdit = isAdmin || this.reports.canEmployeeEdit(r, it, viewer);

    const lines = [
      `✏️ <b>${no}-qator</b> · ${esc(vehicle?.name ?? '?')} · ${formatDateShort(r.date)}`,
      `🚗 ${esc(it.carName)}`,
      `💰 Moyka: <b>${formatMoney(it.washPrice)}</b>`,
      ...it.payments.map((p) => `     ${PAYMENT_ICON[p.method]} ${esc(paymentName(p))}: ${formatMoney(p.amount)}`),
      `🎁 Chivi: ${formatMoney(it.tip)}${it.tip && !it.tipInHand ? ' <i>(firmaga)</i>' : ''}`,
      `💵 Pulni oldi: ${n(it.collectedBy)}`,
      `✍️ Kiritdi: ${n(it.createdBy)}`,
      `👷 Ulush: <b>${formatMoney(it.totalShare)}</b> → ${it.shares.map((s) => `${n(s.employeeId)} ${formatMoney(s.amount)}`).join(', ')}`,
    ];
    if (it.tip) {
      lines.push(`🎁 Chivi: ${it.tipShares.map((s) => `${n(s.employeeId)} ${formatMoney(s.amount)}`).join(', ')}`);
    }
    if (!canEdit) lines.push('', "<i>Bu qatorni o'zgartira olmaysiz.</i>");

    const iid = String(it._id);
    const kb = new InlineKeyboard();
    if (opts.confirmDelete && canEdit) {
      lines.push('', `❓ <b>${no}-qatorni o'chirasizmi?</b>`);
      kb.text("✅ Ha, o'chirish", CB.repDelYes(rid, iid)).text("⬅️ Yo'q", CB.repItem(rid, iid, opts.from));
      return view(lines.join('\n'), kb);
    }
    if (canEdit) {
      kb.text('✏️ Nomi', CB.repEdit('n', rid, iid)).text("💰 Summa va to'lov", CB.repEdit('m', rid, iid)).row();
    }
    if (isAdmin) {
      kb.text("👥 Ulushni bo'lish", CB.repSplit(rid, iid)).text('💵 Pulni kim oldi', CB.repCollector(rid, iid)).row();
    }
    if (canEdit) kb.text("🗑 O'chirish", CB.repDel(rid, iid)).row();
    kb.text('⬅️ Orqaga', CB.repView(rid, opts.from));
    return view(lines.join('\n'), kb);
  }

  async splitPicker(reportId: string, itemId: string, viewer: Actor): Promise<View> {
    const base = await this.itemView(reportId, itemId, viewer);
    const crew = await this.crewList(reportId);
    const kb = new InlineKeyboard().text("⚖️ Hammaga teng", CB.repSplitEqual(reportId, itemId)).row();
    crew.forEach((c, i) => kb.text(`👤 Faqat ${c.name}`, CB.repSplitOne(reportId, itemId, i)).row());
    if (crew.length > 1) kb.text("✍️ Summalarni kiritish", CB.repSplitCustom(reportId, itemId)).row();
    kb.text('⬅️ Orqaga', CB.repItem(reportId, itemId));
    return view(`${base.text}\n\n👥 <b>Ulush va chivini qanday bo'lamiz?</b>`, kb);
  }

  async collectorPicker(reportId: string, itemId: string, viewer: Actor): Promise<View> {
    const base = await this.itemView(reportId, itemId, viewer);
    const crew = await this.crewList(reportId);
    const kb = new InlineKeyboard();
    crew.forEach((c, i) => kb.text(c.name, CB.repCollectorSet(reportId, itemId, i)).row());
    kb.text('⬅️ Orqaga', CB.repItem(reportId, itemId));
    return view(`${base.text}\n\n💵 <b>Mijozdan pulni kim oldi?</b>`, kb);
  }

  async historyView(reportId: string): Promise<View> {
    const r = await this.reports.getOrFail(reportId);
    const [logs, vehicle] = await Promise.all([this.reports.history(r._id, 20), this.vehicles.findById(r.vehicleId)]);
    const userIds = [...new Set(logs.map((l) => String(l.userId)).filter((x) => x !== 'null'))];
    const users = await this.users.find({ _id: { $in: userIds.map((id) => new Types.ObjectId(id)) } }).select('fullName role').lean();
    const who = new Map(users.map((u) => [String(u._id), `${u.role === Role.Admin ? '👑 ' : ''}${u.fullName}`]));

    const lines = [`📜 <b>O'zgarishlar</b> · ${esc(vehicle?.name ?? '?')} · ${formatDateKey(r.date)}`, ''];
    for (const l of logs) {
      lines.push(`<b>${formatDateTime(l.at)}</b> · ${esc(who.get(String(l.userId)) ?? 'tizim')}\n${esc(l.summary ?? l.action)}`);
    }
    if (!logs.length) lines.push("<i>Hali o'zgarish yo'q.</i>");
    return view(fitText('', lines, ''), new InlineKeyboard().text('⬅️ Orqaga', CB.repView(String(r._id))));
  }

  // ─────────────────────────── Admin: kunlar ───────────────────────────

  async dayView(date: string): Promise<View> {
    const today = todayKey();
    const [vehicles, reports] = await Promise.all([this.vehicles.listAll(), this.reports.listByDate(date)]);
    const byVehicle = new Map(reports.map((r) => [String(r.vehicleId), r]));
    const shown = vehicles.filter((v) => v.isActive || byVehicle.has(String(v._id)));

    const sum = { cars: 0, wash: 0, tip: 0, cash: 0, card: 0, share: 0 };
    for (const r of reports) {
      sum.cars += r.totals.cars;
      sum.wash += r.totals.washSum;
      sum.tip += r.totals.tipSum;
      sum.cash += r.totals.cashSum;
      sum.card += r.totals.cardSum;
      sum.share += r.totals.shareSum;
    }

    const label = date === today ? ' (bugun)' : date === addDays(today, -1) ? ' (kecha)' : '';
    const lines = [
      `📋 <b>Hisobotlar · ${formatDateKey(date)}</b>${label}`,
      `🚗 ${sum.cars} ta · 💰 ${formatMoney(sum.wash)} · 🎁 ${formatMoney(sum.tip)}`,
      `💵 Naqd ${formatMoney(sum.cash)} · 💳 Karta/Click ${formatMoney(sum.card)}`,
      `👷 Ulushlar: ${formatMoney(sum.share)}`,
      '',
    ];
    const kb = new InlineKeyboard();
    for (const v of shown) {
      const r = byVehicle.get(String(v._id));
      if (r && r.items.length) {
        const icon = r.submittedBy.length ? '✅' : '📝';
        lines.push(`${icon} <b>${esc(v.name)}</b> — ${r.totals.cars} ta · ${formatMoney(r.totals.washSum)}`);
        kb.text(`${icon} ${v.name} · ${r.totals.cars} ta`, CB.repView(String(r._id))).row();
      } else {
        const crew = await this.assignments.crewForVehicleOnDate(v._id, date);
        lines.push(
          `⏳ <b>${esc(v.name)}</b> — topshirilmagan` +
            (crew.length ? ` (${crew.map((c) => esc(c.fullName)).join(', ')})` : " (xodim yo'q)"),
        );
        kb.text(`⏳ ${v.name}`, r ? CB.repView(String(r._id)) : CB.repNew(String(v._id), date)).row();
      }
    }
    if (!shown.length) lines.push("<i>Mashinalar yo'q.</i>");
    lines.push('', "✅ xodim topshirgan · 📝 admin kiritgan · ⏳ topshirilmagan");

    const prev = addDays(date, -1);
    const next = addDays(date, 1);
    kb.text(`⬅️ ${formatDateShort(prev)}`, CB.day(prev)).text('📅 Sana', CB.dayPick);
    if (next <= today) kb.text(`${formatDateShort(next)} ➡️`, CB.day(next));
    kb.row().text('⬅️ Orqaga', CB.rfShow);
    return view(lines.join('\n'), kb);
  }

  async vehicleHistory(vehicleId: string): Promise<View> {
    const [vehicle, reports] = await Promise.all([
      this.vehicles.getOrFail(vehicleId),
      this.reports.listByVehicle(vehicleId, 15),
    ]);
    const lines = [`📜 <b>${esc(vehicle.name)}</b> — oxirgi hisobotlar`, ''];
    const kb = new InlineKeyboard();
    for (const r of reports) {
      lines.push(`${formatDateKey(r.date)} — ${r.totals.cars} ta · ${formatMoney(r.totals.washSum)} · 🎁 ${formatMoney(r.totals.tipSum)}`);
      kb.text(`${formatDateShort(r.date)} · ${r.totals.cars} ta · ${formatMoney(r.totals.washSum)}`, CB.repView(String(r._id), 'h')).row();
    }
    if (!reports.length) lines.push("<i>Hali hisobot yo'q.</i>");
    kb.text('⬅️ Orqaga', CB.vehView(vehicleId));
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Yordamchi ───────────────────────────

  /** Hisobot ekipaji (tartib raqami callback'da ishlatiladi) */
  async crewList(reportId: string): Promise<Array<{ id: string; name: string }>> {
    const r = await this.reports.getOrFail(reportId);
    const users = await this.users.find({ _id: { $in: r.crew } }).select('fullName').lean();
    const name = new Map(users.map((u) => [String(u._id), u.fullName]));
    return r.crew.map((id) => ({ id: String(id), name: name.get(String(id)) ?? '?' }));
  }

  private assertCanView(r: Pick<DailyReport, 'crew'>, viewer: Actor) {
    if (viewer.role === Role.Admin) return;
    if (!r.crew.some((c) => c.equals(viewer.id))) throw new DomainError('Bu hisobot sizga tegishli emas.');
  }

  private async namesFor(r: DailyReport): Promise<Names> {
    const ids = new Set<string>(r.crew.map(String));
    for (const it of r.items) {
      ids.add(String(it.createdBy));
      ids.add(String(it.collectedBy));
      it.shares.forEach((s) => ids.add(String(s.employeeId)));
      it.tipShares.forEach((s) => ids.add(String(s.employeeId)));
    }
    r.submittedBy.forEach((s) => ids.add(String(s)));
    const users = await this.users
      .find({ _id: { $in: [...ids].map((id) => new Types.ObjectId(id)) } })
      .select('fullName role')
      .lean();
    return new Map(users.map((u) => [String(u._id), u.role === Role.Admin ? `${u.fullName} (admin)` : u.fullName]));
  }
}

/** Har bir xodimning shu hisobotdagi ulushi va chivisi */
export function sumByEmployee(items: ReportItem[]): Array<{ id: Types.ObjectId; share: number; tip: number }> {
  const map = new Map<string, { id: Types.ObjectId; share: number; tip: number }>();
  const get = (id: Types.ObjectId) => {
    const k = String(id);
    if (!map.has(k)) map.set(k, { id, share: 0, tip: 0 });
    return map.get(k)!;
  };
  for (const it of items) {
    it.shares.forEach((s) => (get(s.employeeId).share += s.amount));
    it.tipShares.forEach((s) => (get(s.employeeId).tip += s.amount));
  }
  return [...map.values()];
}

/** Matn uzun bo'lsa o'rtadagi qatorlarni qisqartiradi */
function fitText(head: string, lines: string[], foot: string): string {
  let body = lines.join('\n');
  if (head.length + body.length + foot.length <= MAX_TEXT) return head + body + foot;
  const kept: string[] = [];
  let len = head.length + foot.length + 60;
  for (const l of lines) {
    if (len + l.length + 1 > MAX_TEXT) break;
    kept.push(l);
    len += l.length + 1;
  }
  body = kept.join('\n') + `\n… <i>yana ${lines.length - kept.length} ta qator sig'madi</i>`;
  return head + body + foot;
}
