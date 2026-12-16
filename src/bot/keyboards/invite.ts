import { InlineKeyboard } from 'grammy';

/** Taklif havolasi ostidagi tugmalar: nusxa olish va Telegramda ulashish */
export function inviteKeyboard(link: string): InlineKeyboard {
  const share =
    'https://t.me/share/url?url=' +
    encodeURIComponent(link) +
    '&text=' +
    encodeURIComponent("Botga ulanish uchun havolani bosing va «Start» tugmasini bosing.");
  return new InlineKeyboard().copyText('📋 Nusxa olish', link).url('📤 Ulashish', share);
}
