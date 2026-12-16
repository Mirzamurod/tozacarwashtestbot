import { Conversation, ConversationFlavor } from '@grammyjs/conversations';
import { Context } from 'grammy';
import { UserDocument } from '../database/schemas';

export interface AuthFlavor {
  /** Bazadagi foydalanuvchi (ro'yxatda yo'q bo'lsa null) */
  user: UserDocument | null;
}

/** Tashqi (oddiy handlerlar) konteksti */
export type BotContext = ConversationFlavor<Context & AuthFlavor>;

/**
 * Suhbat (conversation) ichidagi kontekst. Unda ctx.user YO'Q —
 * kerakli id'lar suhbatga argument sifatida beriladi.
 */
export type ConvContext = Context;
export type BotConversation = Conversation<BotContext, ConvContext>;
