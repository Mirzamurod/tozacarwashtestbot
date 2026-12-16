import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** Firmaning xizmat mashinasi (Damas, Labo ...) */
@Schema({ timestamps: true, collection: 'vehicles' })
export class Vehicle {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, default: null, trim: true })
  plateNumber: string | null;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  createdAt: Date;
  updatedAt: Date;
}

export type VehicleDocument = HydratedDocument<Vehicle>;
export const VehicleSchema = SchemaFactory.createForClass(Vehicle);
VehicleSchema.index({ isActive: 1, name: 1 });
