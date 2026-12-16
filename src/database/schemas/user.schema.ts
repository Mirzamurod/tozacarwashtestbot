import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Role } from '../../common/enums';

@Schema({ timestamps: true, collection: 'users' })
export class User {
  /** Xodim invite havolasini bosmaguncha null bo'ladi */
  @Prop({ type: Number, default: null })
  telegramId: number | null;

  @Prop({ type: String, required: true, trim: true })
  fullName: string;

  @Prop({ type: String, default: null })
  username: string | null;

  @Prop({ type: String, default: null })
  phone: string | null;

  @Prop({ type: String, enum: Object.values(Role), required: true })
  role: Role;

  /** Xodimning doimiy xizmat mashinasi (xodim uchun majburiy) */
  @Prop({ type: Types.ObjectId, ref: 'Vehicle', default: null })
  defaultVehicleId: Types.ObjectId | null;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  /** Bir martalik invite token (t.me/<bot>?start=inv_<token>) */
  @Prop({ type: String, default: null })
  inviteToken: string | null;

  @Prop({ type: Date, default: null })
  inviteExpiresAt: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  /** Admin: 📋 Hisobotlar filtri (davr, mashina, xodim, sahifa) — ReportFilterState */
  @Prop({ type: Object, default: null })
  reportFilter: Record<string, unknown> | null;

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index(
  { telegramId: 1 },
  { unique: true, partialFilterExpression: { telegramId: { $type: 'number' } } },
);
UserSchema.index(
  { inviteToken: 1 },
  { unique: true, partialFilterExpression: { inviteToken: { $type: 'string' } } },
);
UserSchema.index({ role: 1, isActive: 1 });
