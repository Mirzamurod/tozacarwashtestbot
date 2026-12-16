import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { Role } from '../../common/enums';
import { BotContext } from '../context';
import { ADMIN_BUTTONS, EMPLOYEE_BUTTONS, menuFor } from '../keyboards/main-menu';
import { T } from '../texts/uz';

/**
 * Asosiy menyu tugmalari. Hozircha bo'limlar keyingi bosqichlarda qo'shiladi.
 * Har bir bo'lim tayyor bo'lganda o'z handleri MenuHandler'dan OLDIN ulanadi.
 */
@Injectable()
export class MenuHandler {
  register(composer: Composer<BotContext>): void {
    composer.command('menu', (ctx) =>
      ctx.reply(T.menu, { reply_markup: menuFor(ctx.user!.role) }),
    );

    composer.hears(ADMIN_BUTTONS, async (ctx) => {
      if (ctx.user!.role !== Role.Admin) {
        return ctx.reply(T.useMenu, { reply_markup: menuFor(ctx.user!.role) });
      }
      return ctx.reply(T.comingSoon);
    });

    composer.hears(EMPLOYEE_BUTTONS, async (ctx) => {
      if (ctx.user!.role !== Role.Employee) {
        return ctx.reply(T.useMenu, { reply_markup: menuFor(ctx.user!.role) });
      }
      return ctx.reply(T.comingSoon);
    });

    // yakunlangan suhbatning eski tugmalari (❌ Bekor qilish va h.k.)
    composer.callbackQuery(/^c:/, async (ctx) => {
      await ctx.answerCallbackQuery({ text: T.conv.stale });
      await ctx.editMessageReplyMarkup().catch(() => {});
    });

    // tushunarsiz xabar — menyuni qayta ko'rsatamiz
    composer.on('message', (ctx) =>
      ctx.reply(T.useMenu, { reply_markup: menuFor(ctx.user!.role) }),
    );
    composer.on('callback_query', (ctx) => ctx.answerCallbackQuery());
  }
}
