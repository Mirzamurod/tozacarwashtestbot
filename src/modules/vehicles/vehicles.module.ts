import { Module } from '@nestjs/common';
import { AssignmentsService } from './assignments.service';
import { VehiclesService } from './vehicles.service';

@Module({
  providers: [VehiclesService, AssignmentsService],
  exports: [VehiclesService, AssignmentsService],
})
export class VehiclesModule {}
