import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BotModule } from './bot/bot.module';
import { AppConfigModule } from './config/app-config.module';
import { DatabaseModule } from './database/database.module';
import { AuditModule } from './modules/audit/audit.module';
import { SeedModule } from './modules/seed/seed.module';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    AuditModule,
    ScheduleModule.forRoot(),
    SeedModule,
    BotModule,
  ],
})
export class AppModule {}
