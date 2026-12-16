import { InlineKeyboard } from 'grammy';
import { DomainError } from '../../common/errors';
import { CB } from '../callbacks';
import { BotConversation, ConvContext } from '../context';
import { ADMIN_BUTTONS, EMPLOYEE_BUTTONS } from '../keyboards/main-menu';
import { esc, T } from '../texts/uz';

export interface AskButton {
  text: string;
  data: string;
}

export type AskResult = { type: 'button'; data: string } | { type: 'text'; text: string };

export interface AskOptions {
  /**
   * Berilsa — menyu tugmasi yoki boshqa xabardagi tugma bosilganda suhbatdan
   * chiqib KETMAYDI, shu ogohlantirishni ko'rsatadi (saqlanmagan ma'lumot bo'lsa).
   */
  blockEscape?: string;
  /** true — "❌ Bekor qilish" tugmasi qo'shilmaydi (menyu tugmasi bilan baribir chiqib ketsa bo'ladi) */
  noCancel?: boolean;
  /**
   * ❌ o'rniga "⬅️ Orqaga" tugmasi. Bosilganda suhbat tugaydi va callback oddiy
   * handlerga uzatiladi (masalan CB.kassa → Kassa ko'rinishi shu xabarda ochiladi).
   */
  back?: AskButton;
}

const MENU_TEXTS = new Set<string>([...ADMIN_BUTTONS, ...EMPLOYEE_BUTTONS]);

/** Asosiy menyu tugmasi yoki buyruq — foydalanuvchi suhbatdan chiqib ketyapti */
function isEscapeText(text: string): boolean {
  return text.startsWith('/') || MENU_TEXTS.has(text);
}

/**
 * Savol yuboradi va javobni kutadi: tugma yoki matn.
 * - ❌ Bekor qilish → suhbat tugaydi
 * - menyu tugmasi / buyruq / boshqa xabardagi tugma → suhbat tugaydi va
 *   update oddiy handlerlarga uzatiladi (foydalanuvchi boshqa bo'limga o'tdi)
 */
export async function ask(
  conv: BotConversation,
  ctx: ConvContext,
  question: string,
  buttons: AskButton[][] = [],
  opts: AskOptions = {},
): Promise<AskResult> {
  const kb = new InlineKeyboard();
  for (const row of buttons) {
    for (const b of row) kb.text(b.text, b.data);
    kb.row();
  }
  if (opts.back) kb.text(opts.back.text, opts.back.data);
  else if (!opts.noCancel) kb.text(T.conv.cancel, CB.convCancel);

  const prompt = await ctx.reply(question, { parse_mode: 'HTML', reply_markup: kb });
  const labels = new Map(buttons.flat().map((b) => [b.data, b.text]));

  for (;;) {
    const c = await conv.wait();

    const data = c.callbackQuery?.data;
    if (data !== undefined) {
      if (data === CB.convCancel) {
        await c.answerCallbackQuery();
        await c.editMessageReplyMarkup().catch(() => {});
        await c.reply(T.conv.cancelled);
        return conv.halt();
      }
      const label = labels.get(data);
      if (label !== undefined && c.callbackQuery?.message?.message_id === prompt.message_id) {
        await c.answerCallbackQuery();
        await c
          .editMessageText(`${question}\n\n✅ <b>${esc(label)}</b>`, { parse_mode: 'HTML' })
          .catch(() => {});
        return { type: 'button', data };
      }
      if (opts.blockEscape) {
        await c.answerCallbackQuery({ text: opts.blockEscape, show_alert: true });
        continue;
      }
      return conv.halt({ next: true });
    }

    const text = c.message?.text;
    if (text !== undefined) {
      if (isEscapeText(text)) {
        if (opts.blockEscape && !text.startsWith('/')) {
          await c.reply(opts.blockEscape);
          continue;
        }
        return conv.halt({ next: true });
      }
      await c.api.editMessageReplyMarkup(prompt.chat.id, prompt.message_id).catch(() => {});
      return { type: 'text', text: text.trim() };
    }

    await c.reply(T.conv.sendText);
  }
}

/**
 * Matn so'raydi. validate xato matnini qaytarsa — qayta so'raydi.
 * skipLabel berilsa, shu tugma bosilganda null qaytadi.
 */
export async function askText(
  conv: BotConversation,
  ctx: ConvContext,
  question: string,
  opts: {
    skipLabel?: string;
    validate?: (text: string) => string | null | Promise<string | null>;
    extraButtons?: AskButton[][];
    blockEscape?: string;
    /** ❌ o'rniga "⬅️ Orqaga" (bosilganda shu callback oddiy handlerga uzatiladi) */
    back?: AskButton;
  } = {},
): Promise<string | null> {
  const buttons: AskButton[][] = [...(opts.extraButtons ?? [])];
  if (opts.skipLabel) buttons.push([{ text: opts.skipLabel, data: CB.convSkip }]);

  let prompt = question;
  for (;;) {
    const r = await ask(conv, ctx, prompt, buttons, { blockEscape: opts.blockEscape, back: opts.back });
    if (r.type === 'button') {
      if (r.data === CB.convSkip) return null;
      return r.data; // extraButtons
    }
    const error = opts.validate ? await opts.validate(r.text) : null;
    if (!error) return r.text;
    prompt = `❗️ ${esc(error)}\n\n${question}`;
  }
}

/** Faqat tugmalardan birini tanlash; tanlangan data qaytadi */
export async function askChoice(
  conv: BotConversation,
  ctx: ConvContext,
  question: string,
  buttons: AskButton[][],
  opts: AskOptions = {},
): Promise<string> {
  let prompt = question;
  for (;;) {
    const r = await ask(conv, ctx, prompt, buttons, opts);
    if (r.type === 'button') return r.data;
    prompt = `❗️ ${T.conv.chooseButton}\n\n${question}`;
  }
}

/** Tasdiqlash: ✅ bosilsa davom etadi, ❌ bosilsa suhbat tugaydi */
export async function confirm(conv: BotConversation, ctx: ConvContext, text: string) {
  await askChoice(conv, ctx, text, [[{ text: T.conv.confirm, data: CB.convConfirm }]]);
}

export type ExternalResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Baza bilan ishlash suhbat ichida faqat shu orqali (replay'da qayta bajarilmaydi).
 * DomainError foydalanuvchiga ko'rsatiladigan xato sifatida qaytadi.
 * Qaytgan qiymat JSON bo'lishi kerak (ObjectId emas, string).
 */
export function external<T>(conv: BotConversation, fn: () => Promise<T>) {
  return conv.external(async (): Promise<ExternalResult<T>> => {
    try {
      return { ok: true, value: await fn() };
    } catch (err) {
      if (err instanceof DomainError) return { ok: false, error: err.userMessage };
      throw err;
    }
  });
}

/** Tugmalarni n tadan qatorlarga bo'ladi */
export function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}
