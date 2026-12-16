import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** Xodimni vaqtincha boshqa mashinaga o'tkazish (dateFrom..dateTo, ikkalasi ham kiradi) */
@Schema({ timestamps: true, collection: 'vehicle_assignments' })
export class VehicleAssignment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Vehicle', required: true })
  vehicleId: Types.ObjectId;

  /** 'YYYY-MM-DD' */
  @Prop({ type: String, required: true })
  dateFrom: string;

  /** 'YYYY-MM-DD' */
  @Prop({ type: String, required: true })
  dateTo: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type VehicleAssignmentDocument = HydratedDocument<VehicleAssignment>;
export const VehicleAssignmentSchema = SchemaFactory.createForClass(VehicleAssignment);
VehicleAssignmentSchema.index({ employeeId: 1, dateFrom: 1, dateTo: 1 });
VehicleAssignmentSchema.index({ vehicleId: 1, dateFrom: 1, dateTo: 1 });
