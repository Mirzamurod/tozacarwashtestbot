import { Inject, Injectable, Logger } from '@nestjs/common';
import { Bot } from 'grammy';
import { UsersService } from '../modules/users/users.service';
import { BOT } from './bot.constants';
import { BotContext } from './context';

type SendOptions = Parameters<Bot<BotContext>['api']['sendMessage']>[2];

/** Bot nomidan xabar yuborish (handlerlardan tashqarida ham) */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Inject(BOT) private readonly bot: Bot<BotContext>,
    private readonly users: UsersService,
  ) {}

  async sendTo(telegramId: number, text: string, options?: SendOptions): Promise<boolean> {
    try {
      await this.bot.api.sendMessage(telegramId, text, { parse_mode: 'HTML', ...options });
      return true;
    } catch (err) {
      this.logger.warn(`Xabar yuborilmadi (${telegramId}): ${(err as Error).message}`);
      return false;
    }
  }

  async sendToAdmins(text: string, options?: SendOptions): Promise<void> {
    const admins = await this.users.listActiveAdmins();
    await Promise.all(admins.map((a) => this.sendTo(a.telegramId as number, text, options)));
  }
}
