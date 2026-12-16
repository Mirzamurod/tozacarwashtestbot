import { DomainError } from '../../common/errors';
import { BotContext } from '../context';
import { T } from '../texts/uz';
import { View, VIEW_OPTS } from '../views/view';

/** Callback bo'lsa — o'sha xabarni tahrirlaydi, aks holda yangi xabar yuboradi */
export async function show(ctx: BotContext, v: View | Promise<View>): Promise<void> {
  const resolved = await v;
  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(resolved.text, { ...VIEW_OPTS, reply_markup: resolved.reply_markup });
      return;
    } catch (err) {
      if (String((err as Error).message).includes('message is not modified')) return;
      // xabar juda eski bo'lsa tahrirlab bo'lmaydi — yangisini yuboramiz
    }
  }
  await ctx.reply(resolved.text, { ...VIEW_OPTS, reply_markup: resolved.reply_markup });
}

/** Callback handler: DomainError bo'lsa alert ko'rsatadi, oxirida callback'ga javob beradi */
export function action(fn: (ctx: BotContext) => Promise<unknown>, toast?: string) {
  return async (ctx: BotContext) => {
    try {
      await fn(ctx);
      if (ctx.callbackQuery) await ctx.answerCallbackQuery(toast ? { text: toast } : undefined).catch(() => {});
    } catch (err) {
      if (err instanceof DomainError) {
        if (ctx.callbackQuery) {
          await ctx.answerCallbackQuery({ text: err.userMessage, show_alert: true }).catch(() => {});
        } else {
          await ctx.reply(`❗️ ${err.userMessage}`);
        }
        return;
      }
      throw err;
    }
  };
}

/**
 * Kartadagi tugmadan suhbat boshlash: avval kartaning tugmalari olib tashlanadi
 * (eski xabardagi tugmalar qayta bosilmasin), keyin suhbat boshlanadi.
 */
export async function enterFromCard(ctx: BotContext, name: string, ...args: string[]) {
  await ctx.editMessageReplyMarkup().catch(() => {});
  await enterConversation(ctx, name, ...args);
}

/** Suhbatni boshlash (avvalgi tugallanmagan suhbat bekor qilinadi) */
export async function enterConversation(ctx: BotContext, name: string, ...args: string[]) {
  if (ctx.callbackQuery) await ctx.answerCallbackQuery().catch(() => {});
  await ctx.conversation.exitAll();
  await ctx.conversation.enter(name, String(ctx.user!._id), ...args);
}

export { T };
