import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { SeedService } from './seed.service';

@Module({
  imports: [UsersModule, SettingsModule, CategoriesModule],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
