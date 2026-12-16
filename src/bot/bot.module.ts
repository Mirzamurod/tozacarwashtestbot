import { Module } from '@nestjs/common';
import { Bot } from 'grammy';
import { AppConfigService } from '../config/app-config.service';
import { ReportsModule } from '../modules/reports/reports.module';
import { CategoriesModule } from '../modules/categories/categories.module';
import { SettingsModule } from '../modules/settings/settings.module';
import { StatsModule } from '../modules/stats/stats.module';
import { LedgerModule } from '../modules/ledger/ledger.module';
import { MoneyConversations } from './conversations/money.conversations';
import { MoneyHandler } from './handlers/money.handler';
import { MoneyViewsService } from './views/money-views.service';
import { UsersModule } from '../modules/users/users.module';
import { VehiclesModule } from '../modules/vehicles/vehicles.module';
import { BOT } from './bot.constants';
import { BotService } from './bot.service';
import { BotContext } from './context';
import { OnboardConversations } from './conversations/onboard.conversations';
import { AdminConversations } from './conversations/admin.conversations';
import { ReportConversations } from './conversations/report.conversations';
import { SettingsConversations } from './conversations/settings.conversations';
import { StatsSettingsHandler } from './handlers/stats-settings.handler';
import { ReminderService } from './reminder.service';
import { SettingsViewsService } from './views/settings-views.service';
import { StatsViewsService } from './views/stats-views.service';
import { ReportsHandler } from './handlers/reports.handler';
import { ReportNotifyService } from './report-notify.service';
import { ReportViewsService } from './views/report-views.service';
import { ReportListViewsService } from './views/report-list-views.service';
import { EmployeesHandler } from './handlers/employees.handler';
import { MenuHandler } from './handlers/menu.handler';
import { VehiclesHandler } from './handlers/vehicles.handler';
import { InviteLinkService } from './invite-link.service';
import { AdminViewsService } from './views/admin-views.service';
import { StartHandler } from './handlers/start.handler';
import { NotificationService } from './notification.service';

@Module({
  imports: [UsersModule, VehiclesModule, SettingsModule, ReportsModule, StatsModule, CategoriesModule, LedgerModule],
  providers: [
    {
      provide: BOT,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => new Bot<BotContext>(config.botToken),
    },
    BotService,
    NotificationService,
    InviteLinkService,
    AdminViewsService,
    AdminConversations,
    OnboardConversations,
    ReportViewsService,
    ReportListViewsService,
    ReportNotifyService,
    ReportConversations,
    ReportsHandler,
    StatsViewsService,
    SettingsViewsService,
    SettingsConversations,
    StatsSettingsHandler,
    ReminderService,
    MoneyViewsService,
    MoneyConversations,
    MoneyHandler,
    StartHandler,
    VehiclesHandler,
    EmployeesHandler,
    MenuHandler,
  ],
  exports: [BOT, BotService, NotificationService, ReminderService],
})
export class BotModule {}
