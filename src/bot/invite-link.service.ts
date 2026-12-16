import { Inject, Injectable } from '@nestjs/common';
import { Bot } from 'grammy';
import { Types } from 'mongoose';
import { DomainError } from '../common/errors';
import { SettingsService } from '../modules/settings/settings.service';
import { INVITE_PREFIX, UsersService } from '../modules/users/users.service';
import { BOT } from './bot.constants';
import { BotContext } from './context';

@Injectable()
export class InviteLinkService {
  constructor(
    @Inject(BOT) private readonly bot: Bot<BotContext>,
    private readonly users: UsersService,
    private readonly settings: SettingsService,
  ) {}

  /** t.me/<bot>?start=inv_<token> */
  build(token: string): string {
    return `https://t.me/${this.bot.botInfo.username}?start=${INVITE_PREFIX}${token}`;
  }

  /** Yangi bir martalik havola yaratadi (eskisi bekor bo'ladi) */
  async issue(userId: Types.ObjectId | string): Promise<{ link: string; expiresAt: Date }> {
    const user = await this.users.findById(userId);
    if (!user?.phone) {
      throw new DomainError("Avval xodimning telefon raqamini kiriting — havola faqat shu raqam egasi uchun ishlaydi.");
    }
    const { inviteTtlDays } = await this.settings.get();
    const token = await this.users.issueInviteToken(new Types.ObjectId(String(userId)), inviteTtlDays);
    return {
      link: this.build(token),
      expiresAt: new Date(Date.now() + inviteTtlDays * 24 * 60 * 60 * 1000),
    };
  }
}
