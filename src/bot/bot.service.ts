import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { autoRetry } from '@grammyjs/auto-retry';
import { conversations } from '@grammyjs/conversations';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Role } from '../common/enums';
import { Bot, Composer, GrammyError, HttpError } from 'grammy';
import { UsersService } from '../modules/users/users.service';
import { BOT } from './bot.constants';
import { BotContext, ConvContext } from './context';
import { AdminConversations } from './conversations/admin.conversations';
import { mongoConversationStorage } from './conversations/storage';
import { ReportConversations } from './conversations/report.conversations';
import { SettingsConversations } from './conversations/settings.conversations';
import { MoneyConversations } from './conversations/money.conversations';
import { OnboardConversations } from './conversations/onboard.conversations';
import { MoneyHandler } from './handlers/money.handler';
import { StatsSettingsHandler } from './handlers/stats-settings.handler';
import { EmployeesHandler } from './handlers/employees.handler';
import { ReportsHandler } from './handlers/reports.handler';
import { VehiclesHandler } from './handlers/vehicles.handler';
import { MenuHandler } from './handlers/menu.handler';
import { StartHandler } from './handlers/start.handler';
import { loadUser, requireUser } from './middlewares/auth.middleware';
import { T } from './texts/uz';

const AUTO_RETRY = { maxRetryAttempts: 3, maxDelaySeconds: 10 };

@Injectable()
export class BotService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BotService.name);

  constructor(
    @Inject(BOT) private readonly bot: Bot<BotContext>,
    private readonly users: UsersService,
    private readonly startHandler: StartHandler,
    private readonly onboardConversations: OnboardConversations,
    private readonly menuHandler: MenuHandler,
    private readonly adminConversations: AdminConversations,
    private readonly vehiclesHandler: VehiclesHandler,
    private readonly employeesHandler: EmployeesHandler,
    private readonly reportConversations: ReportConversations,
    private readonly reportsHandler: ReportsHandler,
    private readonly settingsConversations: SettingsConversations,
    private readonly moneyConversations: MoneyConversations,
    private readonly moneyHandler: MoneyHandler,
    private readonly statsSettingsHandler: StatsSettingsHandler,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.setup();
    await this.bot.init(); // token noto'g'ri bo'lsa shu yerda xato beradi
    await this.bot.api.setMyCommands([
      { command: 'start', description: 'Botni ishga tushirish' },
      { command: 'menu', description: 'Asosiy menyu' },
    ]);

    // long polling — fonda ishlaydi, await qilinmaydi
    this.bot
      .start({
        allowed_updates: ['message', 'callback_query'],
        onStart: (info) => this.logger.log(`Bot ishga tushdi: @${info.username}`),
      })
      .catch((err: Error) => {
        this.logger.error(`Polling to'xtadi: ${err.message}`);
        process.exit(1); // PM2 qayta ishga tushiradi
      });
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.bot.isRunning()) {
      await this.bot.stop();
      this.logger.log("Bot to'xtatildi");
    }
  }

  get username(): string {
    return this.bot.botInfo.username ?? '';
  }

  private setup(): void {
    const bot = this.bot;
    bot.api.config.use(autoRetry(AUTO_RETRY));

    // faqat shaxsiy chatlar (guruhlardagi xabarlar e'tiborsiz qoldiriladi)
    const pm = new Composer<BotContext>();
    bot.chatType('private').use(pm);

    pm.use(loadUser(this.users));
    pm.use(
      conversations<BotContext, ConvContext>({
        storage: mongoConversationStorage(this.connection),
        // suhbat ichidagi ctx.api alohida yaratiladi — autoRetry'ni unga ham ulaymiz
        plugins: [
          (ctx, next) => {
            ctx.api.config.use(autoRetry(AUTO_RETRY));
            return next();
          },
        ],
      }),
    );
    this.onboardConversations.register(pm); // havola orqali kirish — ro'yxatdan o'tmaganlar uchun
    this.startHandler.register(pm); // invite ro'yxatdan o'tmaganlar uchun ham ishlashi kerak
    pm.use(requireUser);

    // suhbatlar (bir necha qadamli kiritish) — faol suhbat bo'lsa update shu yerda ushlanadi
    this.adminConversations.register(pm);
    this.reportConversations.register(pm);
    this.settingsConversations.register(pm);
    this.moneyConversations.register(pm);

    // admin ham, xodim ham (ruxsat servis darajasida tekshiriladi)
    this.reportsHandler.registerCommon(pm);
    this.moneyHandler.registerCommon(pm);

    // faqat admin
    const admin = pm.filter((ctx) => ctx.user?.role === Role.Admin);
    this.vehiclesHandler.register(admin);
    this.employeesHandler.register(admin);
    this.reportsHandler.registerAdmin(admin);
    this.statsSettingsHandler.register(admin);
    this.moneyHandler.registerAdmin(admin);

    this.menuHandler.register(pm);

    bot.catch(async (err) => {
      const e = err.error;
      if (e instanceof GrammyError) {
        this.logger.error(`Telegram xatosi: ${e.description}`);
      } else if (e instanceof HttpError) {
        this.logger.error(`Tarmoq xatosi: ${e.message}`);
      } else {
        this.logger.error(`Kutilmagan xato: ${(e as Error)?.stack ?? String(e)}`);
      }
      try {
        await err.ctx.reply(T.genericError);
      } catch {
        // javob ham ketmasa — e'tiborsiz qoldiramiz
      }
    });
  }
}
