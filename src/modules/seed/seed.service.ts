import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { CategoriesService } from '../categories/categories.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';

/**
 * Boshlang'ich ma'lumotlar: admin, sozlamalar, kategoriyalar.
 * Idempotent: har ishga tushishda chaqirilsa ham mavjud ma'lumotni buzmaydi.
 */
@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly users: UsersService,
    private readonly settings: SettingsService,
    private readonly categories: CategoriesService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.run();
  }

  async run(): Promise<void> {
    await this.settings.ensureDefaults();
    await this.categories.ensureDefaults();
    await this.users.ensureAdmin(this.config.adminTelegramId);
    this.logger.log("Boshlang'ich ma'lumotlar tayyor");
  }
}
