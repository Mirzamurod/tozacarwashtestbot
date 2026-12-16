import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

const logger = new Logger('Bootstrap');

/** Ko'p uchraydigan ishga tushish xatolari uchun tushunarli izoh */
function hint(err: Error): string | null {
  const m = err.message;
  if (m.includes('401')) return "BOT_TOKEN noto'g'ri yoki bekor qilingan — @BotFather dan tokenni tekshiring.";
  if (m.includes('409')) return 'Shu token bilan boshqa bot nusxasi ishlayapti — faqat bittasini qoldiring.';
  if (/ECONNREFUSED|MongooseServerSelectionError|Authentication failed/i.test(m)) {
    return "MongoDB ga ulanib bo'lmadi — MONGO_URI va MongoDB ishlayotganini tekshiring (systemctl status mongod).";
  }
  if (/ENOTFOUND|ETIMEDOUT|EAI_AGAIN/.test(m)) return "Internet yoki api.telegram.org ga ulanishda muammo.";
  return null;
}

process.on('unhandledRejection', (reason) => {
  logger.error(`Ushlanmagan xato: ${(reason as Error)?.stack ?? String(reason)}`);
});

async function bootstrap() {
  // HTTP server kerak emas — faqat bot (long polling)
  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false, // xato bootstrap().catch ga yetib kelsin (izoh chiqarish uchun)
    logger: process.env.NODE_ENV === 'production' ? ['log', 'warn', 'error'] : undefined,
  });
  app.enableShutdownHooks();
}

bootstrap().catch((err: Error) => {
  // modul yuklanishidagi xatolarni Nest o'zi to'liq chiqaradi — takrorlamaymiz
  if (!err.message.startsWith('.env')) logger.error(err.message);
  const h = hint(err);
  if (h) logger.error(`👉 ${h}`);
  process.exit(1);
});
