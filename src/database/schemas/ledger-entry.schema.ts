import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LedgerStatus, LedgerType, MoneyMethod, OpeningKind, PaidFrom } from '../../common/enums';

/** Barcha pul harakatlari. Balanslar shu yerdan va daily_reports dan hisoblanadi. */
@Schema({ timestamps: true, collection: 'ledger' })
export class LedgerEntry {
  @Prop({ type: String, enum: Object.values(LedgerType), required: true })
  type: LedgerType;

  /** Har doim musbat butun son (so'm) */
  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, enum: Object.values(MoneyMethod), default: MoneyMethod.Cash })
  method: MoneyMethod;

  /** Xarajat kimning pulidan: admin kassasidanmi yoki xodim qo'lidagi pulidanmi */
  @Prop({ type: String, enum: Object.values(PaidFrom), default: PaidFrom.Kassa })
  paidFrom: PaidFrom;

  @Prop({ type: String, enum: [...Object.values(OpeningKind), null], default: null })
  openingKind: OpeningKind | null;

  @Prop({ type: Types.ObjectId, ref: 'Category', default: null })
  categoryId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  employeeId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Vehicle', default: null })
  vehicleId: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(LedgerStatus), default: LedgerStatus.Confirmed })
  status: LedgerStatus;

  /** Bitta amalda yaratilgan yozuvlarni bog'laydi (masalan, moyka puli + chivi topshirish) */
  @Prop({ type: String, default: null })
  groupId: string | null;

  /** 'YYYY-MM-DD' */
  @Prop({ type: String, required: true })
  date: string;

  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type LedgerEntryDocument = HydratedDocument<LedgerEntry>;
export const LedgerEntrySchema = SchemaFactory.createForClass(LedgerEntry);

LedgerEntrySchema.index({ date: 1, type: 1 });
LedgerEntrySchema.index({ employeeId: 1, type: 1, status: 1 });
LedgerEntrySchema.index({ vehicleId: 1, date: 1 });
LedgerEntrySchema.index({ groupId: 1 });
LedgerEntrySchema.index({ status: 1, type: 1 });
