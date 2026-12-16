import { Module } from '@nestjs/common';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { BalanceService } from './balance.service';
import { LedgerService } from './ledger.service';

@Module({
  imports: [VehiclesModule],
  providers: [BalanceService, LedgerService],
  exports: [BalanceService, LedgerService],
})
export class LedgerModule {}
