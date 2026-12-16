import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { Role } from '../../common/enums';
import { INVITE_PREFIX, UsersService } from '../../modules/users/users.service';
import { BotContext } from '../context';
import { menuFor } from '../keyboards/main-menu';
import { ONBOARD_CONV, OnboardConversations } from '../conversations/onboard.conversations';
import { esc, T } from '../texts/uz';

/** /start (oddiy va invite deep-link bilan). requireUser dan OLDIN ulanadi. */
@Injectable()
export class StartHandler {
  constructor(
    private readonly users: UsersService,
  ) {}

  register(composer: Composer<BotContext>): void {
    composer.command('start', async (ctx) => {
      const payload = ctx.match.trim();
      if (payload.startsWith(INVITE_PREFIX)) {
        return this.handleInvite(ctx, payload.slice(INVITE_PREFIX.length));
      }
      return this.showMenu(ctx);
    });
  }

  private async showMenu(ctx: BotContext): Promise<void> {
    await ctx.conversation.exitAll(); // tugallanmagan suhbat bo'lsa bekor qilinadi
    const user = ctx.user;
    if (!user) {
      await ctx.reply(T.noAccess, { reply_markup: { remove_keyboard: true } });
      return;
    }
    if (!user.isActive) {
      await ctx.reply(T.inactive, { reply_markup: { remove_keyboard: true } });
      return;
    }
    const name = esc(user.fullName);
    const text = user.role === Role.Admin ? T.welcomeAdmin(name) : T.welcomeEmployee(name);
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: menuFor(user.role) });
  }

  private async handleInvite(ctx: BotContext, token: string): Promise<void> {
    if (!ctx.from) return;
    await ctx.conversation.exitAll();
    if (ctx.user) {
      await ctx.reply(T.invite.alreadyRegistered);
      return this.showMenu(ctx);
    }

    const check = await this.users.checkInvite(token, ctx.from.id);
    if (!check.ok) {
      await ctx.reply(OnboardConversations.failText(check.reason), { reply_markup: { remove_keyboard: true } });
      return;
    }
    await ctx.conversation.enter(ONBOARD_CONV, token);
  }

}
