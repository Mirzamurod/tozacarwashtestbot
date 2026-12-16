import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InlineKeyboard } from 'grammy';
import { Model, Types } from 'mongoose';
import { formatDateKey, formatDateShort, formatDateTime, todayKey } from '../../common/date.util';
import { Role } from '../../common/enums';
import { formatPhone } from '../../common/text.util';
import { User } from '../../database/schemas';
import { AssignmentsService } from '../../modules/vehicles/assignments.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB } from '../callbacks';
import { BalanceService, employeeOf } from '../../modules/ledger/balance.service';
import { formatMoney } from '../../common/money.util';
import { InviteLinkService } from '../invite-link.service';
import { esc } from '../texts/uz';
import { View, view } from './view';

/** Admin uchun mashina va xodim ekranlari */
@Injectable()
export class AdminViewsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly vehicles: VehiclesService,
    private readonly assignments: AssignmentsService,
    private readonly invites: InviteLinkService,
    private readonly balances: BalanceService,
  ) {}

  // ─────────────────────────── Mashinalar ───────────────────────────

  async vehicleList(): Promise<View> {
    const [vehicles, counts] = await Promise.all([
      this.vehicles.listAll(),
      this.users.aggregate<{ _id: Types.ObjectId; n: number }>([
        { $match: { role: Role.Employee, isActive: true, telegramId: { $ne: null }, defaultVehicleId: { $ne: null } } },
        { $group: { _id: '$defaultVehicleId', n: { $sum: 1 } } },
      ]),
    ]);
    const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
    const activeCount = vehicles.filter((v) => v.isActive).length;

    const kb = new InlineKeyboard();
    kb.text("➕ Mashina qo'shish", CB.vehAdd).row();
    for (const v of vehicles) {
      const label =
        `${v.isActive ? '' : '🚫 '}${v.name}` +
        (v.plateNumber ? ` · ${v.plateNumber}` : '') +
        ` · 👷${countBy.get(String(v._id)) ?? 0}`;
      kb.text(label, CB.vehView(String(v._id))).row();
    }

    const text = vehicles.length
      ? `🚐 <b>Mashinalar</b> (faol: ${activeCount}, jami: ${vehicles.length})\n\nMashinani tanlang:`
      : "🚐 <b>Mashinalar</b>\n\nHali mashina qo'shilmagan.";
    return view(text, kb);
  }

  async vehicleCard(id: string, opts: { confirmOff?: boolean } = {}): Promise<View> {
    const v = await this.vehicles.getOrFail(id);
    const today = todayKey();
    const [defaults, crew] = await Promise.all([
      this.users
        .find({ role: Role.Employee, isActive: true, telegramId: { $ne: null }, defaultVehicleId: v._id })
        .select('fullName')
        .sort({ fullName: 1 })
        .lean(),
      this.assignments.crewForVehicleOnDate(v._id, today),
    ]);

    const lines = [
      `🚐 <b>${esc(v.name)}</b>`,
      `🔢 Raqami: ${v.plateNumber ? esc(v.plateNumber) : '<i>kiritilmagan</i>'}`,
      `Holat: ${v.isActive ? '✅ Faol' : '🚫 Nofaol'}`,
      `👷 Doimiy xodimlar: ${defaults.length ? defaults.map((u) => esc(u.fullName)).join(', ') : "<i>yo'q</i>"}`,
      `📅 Bugungi ekipaj (${formatDateShort(today)}): ` +
        (crew.length
          ? crew
              .map(
                (m) =>
                  esc(m.fullName) + (m.temporary ? ' <i>(vaqtincha)</i>' : ''),
              )
              .join(', ')
          : '<i>hech kim</i>'),
    ];

    const kb = new InlineKeyboard();
    const vid = String(v._id);
    if (opts.confirmOff) {
      lines.push('', '❓ <b>Mashinani nofaol qilasizmi?</b>');
      kb.text('✅ Ha, nofaol qilish', CB.vehOffYes(vid)).text("⬅️ Yo'q", CB.vehView(vid));
      return view(lines.join('\n'), kb);
    }
    kb.text('✏️ Nomi', CB.vehName(vid)).text('🔢 Raqami', CB.vehPlate(vid)).row();
    kb.text('📜 Hisobotlar tarixi', CB.vehHistory(vid)).row();
    kb.text(v.isActive ? '🚫 Nofaol qilish' : '✅ Faollashtirish', v.isActive ? CB.vehOff(vid) : CB.vehOn(vid)).row();
    kb.text('⬅️ Orqaga', CB.vehList);
    return view(lines.join('\n'), kb);
  }

  // ─────────────────────────── Xodimlar ───────────────────────────

  /** Faqat taklifni qabul qilgan (botga kirgan) xodimlar; kirmaganlar — "📨 Yuborilgan takliflar"da */
  async employeeList(): Promise<View> {
    const [employees, pendingCount, vehicles] = await Promise.all([
      this.users.find({ role: Role.Employee, telegramId: { $ne: null } }).sort({ isActive: -1, fullName: 1 }).lean(),
      this.users.countDocuments({ role: Role.Employee, isActive: true, telegramId: null }),
      this.vehicles.listAll(),
    ]);
    const vehicleName = new Map(vehicles.map((v) => [String(v._id), v.name]));

    const kb = new InlineKeyboard();
    kb.text("➕ Xodim qo'shish", CB.empAdd).row();
    for (const e of employees) {
      const veh = e.defaultVehicleId ? vehicleName.get(String(e.defaultVehicleId)) : null;
      kb.text(`${e.isActive ? '👷' : '🚫'} ${e.fullName}${veh ? ` · ${veh}` : ''}`, CB.empView(String(e._id))).row();
    }
    if (pendingCount) kb.text(`📨 Yuborilgan takliflar (${pendingCount})`, CB.empPending).row();

    const active = employees.filter((e) => e.isActive).length;
    const text = employees.length
      ? `👷 <b>Xodimlar</b> (faol: ${active}, jami: ${employees.length})\n\nXodimni tanlang:`
      : "👷 <b>Xodimlar</b>\n\nHali botga kirgan xodim yo'q.";
    return view(text, kb);
  }

  /** Taklif havolasi yuborilgan, lekin hali botga kirmagan xodimlar */
  async pendingInvites(): Promise<View> {
    const pending = await this.users
      .find({ role: Role.Employee, isActive: true, telegramId: null })
      .sort({ createdAt: -1 })
      .lean();
    const kb = new InlineKeyboard();
    const lines = ['📨 <b>Yuborilgan takliflar</b>', ''];
    if (!pending.length) {
      lines.push("<i>Kutilayotgan taklif yo'q.</i>");
    } else {
      lines.push("Bu xodimlar havolani hali qabul qilmagan. Qabul qilgach, xodimlar ro'yxatiga o'tadi.", '');
      for (const e of pending) {
        const expired = !e.inviteExpiresAt || e.inviteExpiresAt.getTime() <= Date.now();
        lines.push(`${expired ? '⌛️' : '⏳'} ${esc(e.fullName)} · ${e.phone ? formatPhone(e.phone) : '—'}${expired ? " <i>(muddati o'tgan)</i>" : ''}`);
        kb.text(`${expired ? '⌛️' : '⏳'} ${e.fullName}`, CB.empView(String(e._id))).row();
      }
    }
    kb.text('⬅️ Orqaga', CB.empList);
    return view(lines.join('\n'), kb);
  }

  async employeeCard(
    id: string,
    opts: { confirmOff?: boolean; confirmAssignmentId?: string } = {},
  ): Promise<View> {
    const e = await this.users.findOne({ _id: new Types.ObjectId(id), role: Role.Employee }).lean();
    if (!e) return view('Xodim topilmadi.', new InlineKeyboard().text('⬅️ Xodimlar', CB.empList));

    const today = todayKey();
    const [vehicles, upcoming, todayVehicleId] = await Promise.all([
      this.vehicles.listAll(),
      this.assignments.listCurrentAndUpcoming(e._id, today),
      this.assignments.vehicleIdForEmployeeOnDate(e._id, today),
    ]);
    const vName = (vid: Types.ObjectId | null | undefined) =>
      esc(vehicles.find((v) => vid && v._id.equals(vid))?.name ?? "—");

    const eid = String(e._id);
    const lines = [
      `👷 <b>${esc(e.fullName)}</b>`,
      `📞 ${e.phone ? formatPhone(e.phone) : '<i>telefon kiritilmagan</i>'}`,
      `💬 Telegram: ` +
        (e.telegramId ? (e.username ? `@${esc(e.username)}` : '✅ ulangan') : '⏳ hali botga kirmagan'),
      `🚐 Doimiy mashina: <b>${vName(e.defaultVehicleId)}</b>`,
    ];
    const current = upcoming.find((a) => a.dateFrom <= today);
    if (current && todayVehicleId && !todayVehicleId.equals(e.defaultVehicleId ?? new Types.ObjectId())) {
      lines.push(`📅 Bugun: <b>${vName(todayVehicleId)}</b> (vaqtincha, ${formatDateShort(current.dateTo)} gacha)`);
    }
    if (upcoming.length) {
      lines.push("🔁 Vaqtinchalik o'tkazishlar:");
      for (const a of upcoming) {
        lines.push(`   • ${formatDateShort(a.dateFrom)} – ${formatDateShort(a.dateTo)} → ${vName(a.vehicleId)}`);
      }
    }
    lines.push(`Holat: ${e.isActive ? '✅ Faol' : "🚫 O'chirilgan"}`);

    if (e.isActive && !e.telegramId) {
      if (e.inviteToken && e.inviteExpiresAt && e.inviteExpiresAt.getTime() > Date.now()) {
        lines.push(
          '',
          `🔗 Taklif havolasi (${formatDateTime(e.inviteExpiresAt)} gacha):`,
          this.invites.build(e.inviteToken),
        );
      } else {
        lines.push('', "⌛️ Taklif havolasi yo'q yoki muddati tugagan — yangisini yarating.");
      }
    }

    const kb = new InlineKeyboard();

    if (opts.confirmOff) {
      lines.push('', '❓ <b>Xodimni o\'chirasizmi?</b> U botdan foydalana olmaydi, tarixi saqlanadi.');
      const b = employeeOf(await this.balances.snapshot(), eid);
      const debts: string[] = [];
      if (b.hand > 0) debts.push(`qo'lida firma puli ${formatMoney(b.hand)}`);
      if (b.owed > 0) debts.push(`firma unga ish haqi qarz ${formatMoney(b.owed)}`);
      if (b.owed < 0) debts.push(`u firmaga qarz (ortiqcha avans) ${formatMoney(-b.owed)}`);
      if (b.tipHeldTotal > 0) debts.push(`admindagi chivisi ${formatMoney(b.tipHeldTotal)}`);
      if (debts.length) {
        lines.push('', `⚠️ <b>Hisob yopilmagan:</b> ${debts.join('; ')}.`, "O'chirgandan keyin ham 💰 Kassa orqali hisob-kitob qilish mumkin.");
      }
      kb.text("✅ Ha, o'chirish", CB.empOffYes(eid)).text("⬅️ Yo'q", CB.empView(eid));
      return view(lines.join('\n'), kb);
    }
    if (opts.confirmAssignmentId) {
      const a = upcoming.find((x) => String(x._id) === opts.confirmAssignmentId);
      if (a) {
        lines.push(
          '',
          `❓ <b>${formatDateKey(a.dateFrom)} – ${formatDateKey(a.dateTo)}</b> (${vName(a.vehicleId)}) o'tkazishini bekor qilasizmi?`,
        );
        kb.text('✅ Ha, bekor qilish', CB.asgDelYes(String(a._id))).text("⬅️ Yo'q", CB.empView(eid));
        return view(lines.join('\n'), kb);
      }
    }

    if (e.isActive) {
      kb.text('✏️ Ism', CB.empName(eid)).text('📞 Telefon', CB.empPhone(eid)).row();
      kb.text('🚐 Doimiy mashina', CB.empVehicle(eid)).text("🔁 Vaqtincha o'tkazish", CB.empTemp(eid)).row();
      for (const a of upcoming) {
        kb.text(
          `🗑 ${formatDateShort(a.dateFrom)}–${formatDateShort(a.dateTo)} bekor qilish`,
          CB.asgDel(String(a._id)),
        ).row();
      }
      if (!e.telegramId) kb.text('🔗 Yangi havola', CB.empInvite(eid)).row();
      kb.text('💰 Hisobi', CB.empBalance(eid)).text("🚫 O'chirish", CB.empOff(eid)).row();
    } else {
      kb.text('💰 Hisobi', CB.empBalance(eid)).text('✅ Faollashtirish', CB.empOn(eid)).row();
    }
    kb.text('⬅️ Orqaga', e.telegramId ? CB.empList : CB.empPending);
    return view(lines.join('\n'), kb);
  }

  /** Doimiy mashinani tanlash ekrani */
  async employeeVehiclePicker(id: string): Promise<View> {
    const e = await this.users.findById(id).lean();
    const vehicles = await this.vehicles.listActive();
    const kb = new InlineKeyboard();
    kb.text("➕ Mashina qo'shish", CB.vehAdd).row();
    for (const v of vehicles) {
      const current = e?.defaultVehicleId && v._id.equals(e.defaultVehicleId);
      kb.text(`${current ? '✓ ' : ''}${v.name}`, CB.empVehicleSet(id, String(v._id))).row();
    }
    kb.text('⬅️ Orqaga', CB.empView(id));
    return view(`🚐 <b>${esc(e?.fullName ?? '')}</b> uchun doimiy mashinani tanlang:`, kb);
  }
}
