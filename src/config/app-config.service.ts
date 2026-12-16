import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from './env.schema';

/** .env qiymatlariga tiplangan kirish */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get botToken(): string {
    return this.config.get('BOT_TOKEN', { infer: true });
  }

  get mongoUri(): string {
    return this.config.get('MONGO_URI', { infer: true });
  }

  get adminTelegramId(): number {
    return this.config.get('ADMIN_TELEGRAM_ID', { infer: true });
  }

  get isProduction(): boolean {
    return this.config.get('NODE_ENV', { infer: true }) === 'production';
  }
}
