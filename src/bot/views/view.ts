import { InlineKeyboard } from 'grammy';
import { InlineKeyboardButton } from 'grammy/types';

/** Xabar ko'rinishi — JSON'ga aylanadigan oddiy obyekt (suhbat ichida ham ishlatiladi) */
export interface View {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboardButton[][] };
}

export function view(text: string, kb: InlineKeyboard): View {
  return { text, reply_markup: { inline_keyboard: kb.inline_keyboard } };
}

export const VIEW_OPTS = {
  parse_mode: 'HTML' as const,
  link_preview_options: { is_disabled: true },
};
