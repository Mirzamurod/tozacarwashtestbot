import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AuditAction, AuditEntity } from '../../common/enums';

@Schema({ collection: 'audit_logs' })
export class AuditLog {
  @Prop({ type: String, enum: Object.values(AuditEntity), required: true })
  entity: AuditEntity;

  @Prop({ type: Types.ObjectId, required: true })
  entityId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AuditAction), required: true })
  action: AuditAction;

  @Prop({ type: Object, default: null })
  before: Record<string, unknown> | null;

  @Prop({ type: Object, default: null })
  after: Record<string, unknown> | null;

  /** Inson o'qiy oladigan qisqa tavsif: "2-qator: narx 180 000 → 200 000" */
  @Prop({ type: String, default: null })
  summary: string | null;

  /** Kim qildi (tizim avtomatik qilsa null) */
  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  userId: Types.ObjectId | null;

  @Prop({ type: Date, default: () => new Date() })
  at: Date;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ entity: 1, entityId: 1, at: -1 });
AuditLogSchema.index({ at: -1 });
