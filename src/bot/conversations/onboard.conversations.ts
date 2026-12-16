import { createConversation } from '@grammyjs/conversations';
import { Injectable } from '@nestjs/common';
import { Composer, Keyboard } from 'grammy';
import { Role } from '../../common/enums';
import { cleanName, formatPhone, normalizePhone, validateName } from '../../common/text.util';
import { InviteFailReason, UsersService } from '../../modules/users/users.service';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { BotContext, BotConversation, ConvContext } from '../context';
import { menuFor } from '../keyboards/main-menu';
import { NotificationService } from '../notification.service';
import { esc, T } from '../texts/uz';
import { askText, external } from './helpers';

export const ONBOARD_CONV = 'onboard';

/**
 * Xodim taklif havolasi orqali kirganda:
 *  1) o'z kontaktini yuboradi (faqat o'ziniki — Telegram tasdiqlagan raqam),
 *     raqam admin kiritgan raqamga mos kelishi shart;
 *  2) ism-familiyasini o'zi kiritadi.
 * Ro'yxatdan o'tmagan foydalanuvchi uchun — requireUser dan OLDIN ulanadi.
 */
@Injectable()
export class OnboardConversations {
  constructor(
    private readonly users: UsersService,
    private readonly vehicles: VehiclesService,
    private readonly notifications: NotificationService,
  ) {}

  register(composer: Composer<BotContext>): void {
    composer.use(createConversation<BotContext, ConvContext>(this.onboard, ONBOARD_CONV));
  }

  static failText(reason: InviteFailReason): string {
    switch (reason) {
      case 'expired':
        return T.invite.expired;
      case 'already_registered':
        return T.invite.alreadyRegistered;
      case 'phone_mismatch':
        return T.invite.phoneMismatch;
      default:
        return T.invite.notFound;
    }
  }

  private onboard = async (conv: BotConversation, ctx: ConvContext, token: string) => {
    const from = ctx.from!;
    const profile = { id: from.id, first_name: from.first_name, last_name: from.last_name, username: from.username };

    // ── 1. telefon (kontakt tugmasi orqali)
    const kb = new Keyboard().requestContact(T.invite.contactBtn).resized().oneTime();
    await ctx.reply(T.invite.askContact, { parse_mode: 'HTML', reply_markup: kb });

    let phone: string;
    for (;;) {
      const c = await conv.wait();
      if (c.message?.text?.startsWith('/')) return conv.halt({ next: true });
      if (c.callbackQuery) await c.answerCallbackQuery().catch(() => {});
      const contact = c.message?.contact;
      if (!contact) {
        await c.reply(T.invite.useContactButton, { reply_markup: kb });
        continue;
      }
      if (contact.user_id !== from.id) {
        await c.reply(T.invite.notOwnContact, { reply_markup: kb });
        continue;
      }
      phone = normalizePhone(contact.phone_number) ?? contact.phone_number;
      break;
    }

    const check = await external(conv, async () => {
      const r = await this.users.checkInvite(token, from.id);
      if (!r.ok) return r.reason;
      if (r.user.phone === phone) return 'ok';
      await this.notifications.sendToAdmins(
        T.invite.adminMismatch(
          esc([from.first_name, from.last_name].filter(Boolean).join(' ')),
          from.username ?? null,
          esc(formatPhone(phone)),
          esc(r.user.fullName),
        ),
      );
      return 'phone_mismatch' as const;
    });
    if (!check.ok) return ctx.reply(`❗️ ${check.error}`, { reply_markup: { remove_keyboard: true } });
    if (check.value !== 'ok') {
      return ctx.reply(OnboardConversations.failText(check.value), { reply_markup: { remove_keyboard: true } });
    }
    await ctx.reply(T.invite.phoneOk(esc(formatPhone(phone))), {
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true },
    });

    // ── 2. ism-familiya
    const raw = await askText(conv, ctx, T.invite.askName, { validate: (t) => validateName(t, 2, 60) });
    const fullName = cleanName(raw!);

    // ── 3. bog'lash
    const r = await external(conv, async () => {
      const res = await this.users.acceptInvite(token, profile, { phone, fullName });
      if (!res.ok) return { ok: false as const, reason: res.reason };
      const v = res.user.defaultVehicleId ? await this.vehicles.findById(res.user.defaultVehicleId) : null;
      const vehicleName = v ? esc(v.name) : null;
      await this.notifications.sendToAdmins(
        T.invite.adminNotice(esc(fullName), from.username ?? null, vehicleName, esc(formatPhone(phone))),
      );
      return { ok: true as const, vehicleName };
    });
    if (!r.ok) return ctx.reply(`❗️ ${r.error}`);
    if (!r.value.ok) return ctx.reply(OnboardConversations.failText(r.value.reason));

    await ctx.reply(T.invite.accepted(esc(fullName), r.value.vehicleName), {
      parse_mode: 'HTML',
      reply_markup: menuFor(Role.Employee),
    });
  };
}
