import { Global, Logger, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AppConfigService } from '../config/app-config.service';
import { MODEL_DEFINITIONS } from './schemas';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        uri: config.mongoUri,
        // production'da indexlarni qo'lda boshqarish ham mumkin, lekin kichik loyiha uchun avtomatik yetarli
        autoIndex: true,
        connectionFactory: (connection) => {
          const logger = new Logger('MongoDB');
          if (connection.readyState === 1) logger.log('Ulandi');
          connection.on('connected', () => logger.log('Ulandi'));
          connection.on('disconnected', () => logger.warn('Aloqa uzildi'));
          connection.on('error', (err: Error) => logger.error(err.message));
          return connection;
        },
      }),
    }),
    MongooseModule.forFeature(MODEL_DEFINITIONS),
  ],
  exports: [MongooseModule],
})
export class DatabaseModule {}
