import { ModelDefinition } from '@nestjs/mongoose';
import { User, UserSchema } from './user.schema';
import { Vehicle, VehicleSchema } from './vehicle.schema';
import { VehicleAssignment, VehicleAssignmentSchema } from './vehicle-assignment.schema';
import { DailyReport, DailyReportSchema } from './daily-report.schema';
import { LedgerEntry, LedgerEntrySchema } from './ledger-entry.schema';
import { Category, CategorySchema } from './category.schema';
import { Settings, SettingsSchema } from './settings.schema';
import { AuditLog, AuditLogSchema } from './audit-log.schema';

export * from './user.schema';
export * from './vehicle.schema';
export * from './vehicle-assignment.schema';
export * from './daily-report.schema';
export * from './ledger-entry.schema';
export * from './category.schema';
export * from './settings.schema';
export * from './audit-log.schema';

export const MODEL_DEFINITIONS: ModelDefinition[] = [
  { name: User.name, schema: UserSchema },
  { name: Vehicle.name, schema: VehicleSchema },
  { name: VehicleAssignment.name, schema: VehicleAssignmentSchema },
  { name: DailyReport.name, schema: DailyReportSchema },
  { name: LedgerEntry.name, schema: LedgerEntrySchema },
  { name: Category.name, schema: CategorySchema },
  { name: Settings.name, schema: SettingsSchema },
  { name: AuditLog.name, schema: AuditLogSchema },
];
