import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppConfigModule } from './config/app-config.module';
import { DatabaseModule } from './database/database.module';
import { AuditModule } from './modules/audit/audit.module';
import { SeedModule } from './modules/seed/seed.module';

/** Botni ishga tushirmasdan faqat boshlang'ich ma'lumotlarni yozadi */
@Module({ imports: [AppConfigModule, DatabaseModule, AuditModule, SeedModule] })
class SeedAppModule {}

async function run() {
  const app = await NestFactory.createApplicationContext(SeedAppModule); // SeedService.onModuleInit ishlaydi
  await app.close();
}

run().catch((err: Error) => {
  new Logger('Seed').error(err.message, err.stack);
  process.exit(1);
});
