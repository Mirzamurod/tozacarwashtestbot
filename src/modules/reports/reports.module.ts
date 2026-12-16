import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { ReportsService } from './reports.service';

@Module({
  imports: [VehiclesModule, SettingsModule],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
