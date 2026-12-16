import { Module } from '@nestjs/common';
import { ExportService } from './export.service';
import { StatsService } from './stats.service';

@Module({
  providers: [StatsService, ExportService],
  exports: [StatsService, ExportService],
})
export class StatsModule {}
