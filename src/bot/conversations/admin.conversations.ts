import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer, InlineKeyboard } from 'grammy';
import {
  addDays,
  diffDays,
  formatDateKey,
  formatDateShort,
  parseDateInput,
  toDateKey,
  todayKey,
} from '../../common/date.util';
import { cleanName, normalizePhone, normalizePlate, validateName } from '../../common/text.util';
import { UsersService } from '../../modules/users/users.service';
import { AssignmentsService, MAX_ASSIGNMENT_DAYS } from '../../modules/vehicles/assignments.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB } from '../callbacks';
import { BotContext, BotConversation, ConvContext } from '../context';
import { InviteLinkService } from '../invite-link.service';
import { NotificationService } from '../notification.service';
import { esc, T } from '../texts/uz';
import { AdminViewsService } from '../views/admin-views.service';
import { View, VIEW_OPTS } from '../views/view';
import { AskButton, askChoice, askText, chunk, confirm, external } from './helpers';
import { inviteKeyboard } from '../keyboards/invite';

export const CONV = {
  addVehicle: 'addVehicle',
  editVehicleName: 'editVehicleName',
  editVehiclePlate: 'editVehiclePlate',
  addEmployee: 'addEmployee',
  editEmployeeName: 'editEmployeeName',
  editEmployeePhone: 'editEmployeePhone',
  tempTransfer: 'tempTransfer',
} as const;

const PICK = 'pick:';
const DATE = 'd:';
const BACK = '⬅️ Orqaga';

/**
 * Admin suhbatlari. Har biri birinchi argument sifatida actorId (admin _id) oladi.
 * Baza bilan ishlash faqat external() orqali.
 */
@Injectable()
export class AdminConversations {
  constructor(
    private readonly vehicles: VehiclesService,
    private readonly users: UsersService,
    private readonly assignments: AssignmentsService,
    private readonly views: AdminViewsService,
    private readonly invites: InviteLinkService,
    private readonly notifications: NotificationService,
  ) {}

  register(composer: Composer<BotContext>): void {
    const add = (fn: (conv: BotConversation, ctx: ConvContext, ...args: string[]) => Promise<unknown>, id: string) =>
      composer.use(createConversation<BotContext, ConvContext>(fn, id));

    add(this.addVehicle, CONV.addVehicle);
    add(this.editVehicleName, CONV.editVehicleName);
    add(this.editVehiclePlate, CONV.editVehiclePlate);
    add(this.addEmployee, CONV.addEmployee);
    add(this.editEmployeeName, CONV.editEmployeeName);
    add(this.editEmployeePhone, CONV.editEmployeePhone);
    add(this.tempTransfer, CONV.tempTransfer);
  }

  // ─────────────────────────── Mashinalar ───────────────────────────

  private askVehicleName = async (
    conv: BotConversation,
    ctx: ConvContext,
    question: string,
    exceptId?: string,
    back?: AskButton,
  ): Promise<string> => {
    const name = await askText(conv, ctx, question, {
      back,
      validate: async (text) => {
        const err = validateName(text, 2, 40);
        if (err) return err;
        const taken = await external(conv, () => this.vehicles.isNameTaken(cleanName(text), exceptId));
        return taken.ok && taken.value ? `"${cleanName(text)}" nomli mashina allaqachon bor.` : null;
      },
    });
    return cleanName(name!);
  };

  private addVehicle = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const name = await this.askVehicleName(conv, ctx, T.veh.askName);
    const plateRaw = await askText(conv, ctx, T.veh.askPlate, {
      skipLabel: T.veh.skipPlate,
      validate: (t) => (normalizePlate(t) ? null : T.veh.badPlate),
    });
    const plateNumber = plateRaw === null ? null : normalizePlate(plateRaw);

    await confirm(conv, ctx, T.veh.confirmAdd(esc(name), plateNumber ? esc(plateNumber) : null));

    const r = await external(conv, async () => {
      const v = await this.vehicles.create({ name, plateNumber }, actorId);
      return this.views.vehicleCard(String(v._id));
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(`${T.veh.added(esc(name))}\n${T.veh.addEmployeeHint}`, { parse_mode: 'HTML' });
    await this.send(ctx, r.value);
  };

  private editVehicleName = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    vehicleId: string,
  ) => {
    const cur = await external(conv, async () => (await this.vehicles.getOrFail(vehicleId)).name);
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const name = await this.askVehicleName(
      conv,
      ctx,
      `${T.veh.askName}\n\nHozirgi: <b>${esc(cur.value)}</b>`,
      vehicleId,
      { text: BACK, data: CB.vehView(vehicleId) },
    );
    if (!(await this.confirmChange(conv, ctx, '🚐 Mashina nomi', cur.value, name))) return;
    await this.saveVehicle(conv, ctx, actorId, vehicleId, { name });
  };

  private editVehiclePlate = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    vehicleId: string,
  ) => {
    const cur = await external(conv, async () => (await this.vehicles.getOrFail(vehicleId)).plateNumber);
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const plateRaw = await askText(
      conv,
      ctx,
      `${T.veh.askPlate}` + (cur.value ? `\n\nHozirgi: <b>${esc(cur.value)}</b>` : ''),
      {
        skipLabel: cur.value ? T.veh.removePlate : undefined,
        validate: (t) => (normalizePlate(t) ? null : T.veh.badPlate),
        back: { text: BACK, data: CB.vehView(vehicleId) },
      },
    );
    const plateNumber = plateRaw === null ? null : normalizePlate(plateRaw);
    if (!(await this.confirmChange(conv, ctx, '🔢 Davlat raqami', cur.value, plateNumber))) return;
    await this.saveVehicle(conv, ctx, actorId, vehicleId, { plateNumber });
  };

  /**
   * Tahrirni tasdiqlatadi: "eski → yangi". Qiymat o'zgarmagan bo'lsa saqlamaydi (false).
   * ❌ bosilsa suhbat confirm() ichida tugaydi.
   */
  private async confirmChange(
    conv: BotConversation,
    ctx: ConvContext,
    field: string,
    before: string | null | undefined,
    after: string | null,
  ): Promise<boolean> {
    if ((before ?? null) === after) {
      await ctx.reply(T.conv.noChange);
      return false;
    }
    await confirm(conv, ctx, T.conv.confirmChange(field, before ? esc(before) : null, after ? esc(after) : null));
    return true;
  }

  private async saveVehicle(
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    vehicleId: string,
    patch: { name?: string; plateNumber?: string | null },
  ) {
    const r = await external(conv, async () => {
      await this.vehicles.update(vehicleId, patch, actorId);
      return this.views.vehicleCard(vehicleId);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.veh.updated);
    await this.send(ctx, r.value);
  }

  // ─────────────────────────── Xodimlar ───────────────────────────

  private addEmployee = async (conv: BotConversation, ctx: ConvContext, actorId: string) => {
    const vs = await external(conv, async () =>
      (await this.vehicles.listActive()).map((v) => ({ id: String(v._id), name: v.name })),
    );
    if (!vs.ok) return ctx.reply(`❗️ ${vs.error}`);
    if (!vs.value.length) {
      return ctx.reply(T.veh.needVehicleFirst, {
        reply_markup: new InlineKeyboard().text("➕ Mashina qo'shish", CB.vehAdd),
      });
    }

    const name = cleanName(
      (await askText(conv, ctx, T.emp.askName, { validate: (t) => validateName(t, 2, 60) }))!,
    );
    // telefon majburiy: taklif havolasi faqat shu raqam egasi uchun ishlaydi
    const phoneRaw = await askText(conv, ctx, `${T.emp.askPhone}\n\n${T.emp.phoneWhy}`, {
      validate: (t) => (normalizePhone(t) ? null : T.emp.badPhone),
    });
    const phone = normalizePhone(phoneRaw!);

    const picked = await askChoice(
      conv,
      ctx,
      T.emp.askVehicle(esc(name)),
      chunk(vs.value.map((v) => ({ text: v.name, data: PICK + v.id })), 2),
    );
    const vehicleId = picked.slice(PICK.length);
    const vehicleName = vs.value.find((v) => v.id === vehicleId)!.name;

    await confirm(conv, ctx, T.emp.confirmAdd(esc(name), phone ? esc(phone) : null, esc(vehicleName)));

    const r = await external(conv, async () => {
      const user = await this.users.createEmployee(
        { fullName: name, phone, defaultVehicleId: vehicleId },
        actorId,
      );
      const invite = await this.invites.issue(user._id);
      const card = await this.views.employeeCard(String(user._id));
      return { card, link: invite.link, until: formatDateKey(toDateKey(invite.expiresAt)) };
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.emp.added(esc(name)), { parse_mode: 'HTML' });
    await this.send(ctx, r.value.card);
    await ctx.reply(T.emp.inviteMessage(esc(name), r.value.link, r.value.until), {
      ...VIEW_OPTS,
      reply_markup: inviteKeyboard(r.value.link),
    });
  };

  private editEmployeeName = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    employeeId: string,
  ) => {
    const cur = await external(conv, async () => (await this.users.getEmployeeOrFail(employeeId)).fullName);
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const name = await askText(conv, ctx, `${T.emp.askName}\n\nHozirgi: <b>${esc(cur.value)}</b>`, {
      validate: (t) => validateName(t, 2, 60),
      back: { text: BACK, data: CB.empView(employeeId) },
    });
    const fullName = cleanName(name!);
    if (!(await this.confirmChange(conv, ctx, '👷 Ism-familiya', cur.value, fullName))) return;
    await this.saveEmployee(conv, ctx, actorId, employeeId, { fullName });
  };

  private editEmployeePhone = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    employeeId: string,
  ) => {
    const cur = await external(conv, async () => {
      const e = await this.users.getEmployeeOrFail(employeeId);
      return { phone: e.phone, joined: e.telegramId !== null };
    });
    if (!cur.ok) return ctx.reply(`❗️ ${cur.error}`);
    const phoneRaw = await askText(
      conv,
      ctx,
      T.emp.askPhone +
        (cur.value.joined ? '' : `\n\n${T.emp.phoneWhy}`) +
        (cur.value.phone ? `\n\nHozirgi: <b>${esc(cur.value.phone)}</b>` : ''),
      {
        // botga hali kirmagan xodimda telefon majburiy (havola tekshiruvi uchun)
        skipLabel: cur.value.phone && cur.value.joined ? T.emp.removePhone : undefined,
        validate: (t) => (normalizePhone(t) ? null : T.emp.badPhone),
        back: { text: BACK, data: CB.empView(employeeId) },
      },
    );
    const phone = phoneRaw === null ? null : normalizePhone(phoneRaw);
    if (!(await this.confirmChange(conv, ctx, '📞 Telefon', cur.value.phone, phone))) return;
    await this.saveEmployee(conv, ctx, actorId, employeeId, { phone });
  };

  private async saveEmployee(
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    employeeId: string,
    patch: { fullName?: string; phone?: string | null },
  ) {
    const r = await external(conv, async () => {
      await this.users.updateEmployee(employeeId, patch, actorId);
      return this.views.employeeCard(employeeId);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.veh.updated);
    await this.send(ctx, r.value);
  }

  /** Xodimni bir yoki bir necha kunga boshqa mashinaga o'tkazish */
  private tempTransfer = async (
    conv: BotConversation,
    ctx: ConvContext,
    actorId: string,
    employeeId: string,
  ) => {
    const info = await external(conv, async () => {
      const e = await this.users.getEmployeeOrFail(employeeId);
      const others = (await this.vehicles.listActive())
        .filter((v) => !e.defaultVehicleId?.equals(v._id))
        .map((v) => ({ id: String(v._id), name: v.name }));
      return { name: e.fullName, others, today: todayKey() };
    });
    if (!info.ok) return ctx.reply(`❗️ ${info.error}`);
    const { name, others, today } = info.value;
    const back = { text: BACK, data: CB.empView(employeeId) };
    if (!others.length) {
      return ctx.reply(T.emp.noOtherVehicle, {
        reply_markup: new InlineKeyboard().text(back.text, back.data),
      });
    }

    const picked = await askChoice(
      conv,
      ctx,
      T.emp.tempAskVehicle(esc(name)),
      chunk(others.map((v) => ({ text: v.name, data: PICK + v.id })), 2),
      { back },
    );
    const vehicleId = picked.slice(PICK.length);
    const vehicleName = others.find((v) => v.id === vehicleId)!.name;

    const tomorrow = addDays(today, 1);
    const fromRaw = await askText(conv, ctx, T.emp.tempAskFrom, {
      extraButtons: [
        [
          { text: `Bugun (${formatDateShort(today)})`, data: DATE + today },
          { text: `Ertaga (${formatDateShort(tomorrow)})`, data: DATE + tomorrow },
        ],
      ],
      validate: (t) => {
        const d = parseDateInput(t, today);
        if (!d) return T.emp.badDate;
        return d < today ? T.emp.pastDate : null;
      },
    });
    const from = fromRaw!.startsWith(DATE) ? fromRaw!.slice(DATE.length) : parseDateInput(fromRaw!, today)!;

    const toRaw = await askText(conv, ctx, T.emp.tempAskTo, {
      extraButtons: [
        [{ text: `Faqat shu kun (${formatDateShort(from)})`, data: DATE + from }],
        [
          { text: `2 kun (${formatDateShort(addDays(from, 1))} gacha)`, data: DATE + addDays(from, 1) },
          { text: `3 kun (${formatDateShort(addDays(from, 2))} gacha)`, data: DATE + addDays(from, 2) },
        ],
        [{ text: `1 hafta (${formatDateShort(addDays(from, 6))} gacha)`, data: DATE + addDays(from, 6) }],
      ],
      validate: (t) => {
        const d = parseDateInput(t, today);
        if (!d) return T.emp.badDate;
        if (d < from) return T.emp.beforeFrom;
        if (diffDays(from, d) + 1 > MAX_ASSIGNMENT_DAYS) {
          return `Ko'pi bilan ${MAX_ASSIGNMENT_DAYS} kun.`;
        }
        return null;
      },
    });
    const to = toRaw!.startsWith(DATE) ? toRaw!.slice(DATE.length) : parseDateInput(toRaw!, today)!;

    await confirm(
      conv,
      ctx,
      T.emp.tempSummary(esc(name), esc(vehicleName), formatDateKey(from), formatDateKey(to), diffDays(from, to) + 1),
    );

    const r = await external(conv, async () => {
      await this.assignments.create({ employeeId, vehicleId, dateFrom: from, dateTo: to }, actorId);
      const e = await this.users.getEmployeeOrFail(employeeId);
      if (e.telegramId) {
        await this.notifications.sendTo(
          e.telegramId,
          T.emp.notifyTemp(esc(vehicleName), formatDateKey(from), formatDateKey(to)),
        );
      }
      return this.views.employeeCard(employeeId);
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    await ctx.reply(T.emp.tempDone);
    await this.send(ctx, r.value);
  };

  private async send(ctx: ConvContext, v: View) {
    await ctx.reply(v.text, { ...VIEW_OPTS, reply_markup: v.reply_markup });
  }
}

