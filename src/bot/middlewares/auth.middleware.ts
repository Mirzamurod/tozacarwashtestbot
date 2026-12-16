import { Logger } from '@nestjs/common';
import { MiddlewareFn } from 'grammy';
import { UsersService } from '../../modules/users/users.service';
import { BotContext } from '../context';
import { T } from '../texts/uz';

/** ctx.user ni bazadan yuklaydi (ro'yxatda bo'lmasa null) */
export function loadUser(users: UsersService): MiddlewareFn<BotContext> {
  const logger = new Logger('AuthMiddleware');
  return async (ctx, next) => {
    ctx.user = null;
    if (ctx.from && !ctx.from.is_bot) {
      ctx.user = await users.findByTelegramId(ctx.from.id);
      if (ctx.user) {
        await users.syncProfile(ctx.user, ctx.from).catch((err: Error) =>
          logger.warn(`Profilni yangilab bo'lmadi: ${err.message}`),
        );
      }
    }
    await next();
  };
}

/** Faqat faol, ro'yxatdagi foydalanuvchilarni o'tkazadi */
export const requireUser: MiddlewareFn<BotContext> = async (ctx, next) => {
  const user = ctx.user;
  if (user && user.isActive) return next();

  const text = user ? T.inactive : T.noAccess;
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({ text, show_alert: true });
  } else {
    await ctx.reply(text, { reply_markup: { remove_keyboard: true } });
  }
};
