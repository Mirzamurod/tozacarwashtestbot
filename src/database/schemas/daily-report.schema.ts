import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentType } from '../../common/enums';

@Schema({ _id: false })
export class EmployeeAmount {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;
}
export const EmployeeAmountSchema = SchemaFactory.createForClass(EmployeeAmount);

/** Moyka puli uchun bitta to'lov (bir mashina bir necha xil usulda to'lashi mumkin) */
@Schema({ _id: false })
export class ItemPaymentDoc {
  @Prop({ type: String, enum: Object.values(PaymentType), required: true })
  method: PaymentType;

  /** "Boshqa" turi uchun xodim yozgan nom */
  @Prop({ type: String, default: null })
  label: string | null;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  /** Pul pulni olgan xodim qo'lida (naqd) — aks holda firma hisobiga tushgan */
  @Prop({ type: Boolean, required: true })
  inHand: boolean;
}
export const ItemPaymentSchema = SchemaFactory.createForClass(ItemPaymentDoc);

/** Hisobotdagi bitta qator = bitta yuvilgan mashina */
@Schema({ timestamps: true })
export class ReportItem {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  carName: string;

  @Prop({ type: Number, required: true, min: 0 })
  washPrice: number;

  @Prop({ type: Number, default: 0, min: 0 })
  tip: number;

  /** Asosiy (birinchi) to'lov turi — faqat ma'lumot uchun; hisob payments bo'yicha */
  @Prop({ type: String, enum: Object.values(PaymentType), default: PaymentType.Cash })
  paymentType: PaymentType;

  /** Moyka puli qanday to'langan (yig'indisi = washPrice) */
  @Prop({ type: [ItemPaymentSchema], default: [] })
  payments: ItemPaymentDoc[];

  /** Moyka pulining xodim qo'lidagi (naqd) qismi */
  @Prop({ type: Number, default: 0, min: 0 })
  cashAmount: number;

  /** Chivi xodim qo'lidami (yangi yozuvlarda doim true; eski karta yozuvlarida false) */
  @Prop({ type: Boolean, default: true })
  tipInHand: boolean;

  /** Yozilgan paytdagi qoida bo'yicha ekipajning umumiy ulushi */
  @Prop({ type: Number, required: true, min: 0 })
  totalShare: number;

  /** Ulush ekipaj orasida (default: teng) */
  @Prop({ type: [EmployeeAmountSchema], default: [] })
  shares: EmployeeAmount[];

  /** Chivi ekipaj orasida (default: teng) */
  @Prop({ type: [EmployeeAmountSchema], default: [] })
  tipShares: EmployeeAmount[];

  /** Mijozdan pulni kim oldi */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  collectedBy: Types.ObjectId;

  /** Qatorni kim kiritdi */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  sharesEditedByAdmin: boolean;
}
export const ReportItemSchema = SchemaFactory.createForClass(ReportItem);

@Schema({ _id: false })
export class ReportTotals {
  @Prop({ type: Number, default: 0 }) cars: number;
  @Prop({ type: Number, default: 0 }) washSum: number;
  @Prop({ type: Number, default: 0 }) tipSum: number;
  @Prop({ type: Number, default: 0 }) cashSum: number;
  @Prop({ type: Number, default: 0 }) cardSum: number;
  @Prop({ type: Number, default: 0 }) shareSum: number;
}
export const ReportTotalsSchema = SchemaFactory.createForClass(ReportTotals);

/** Bitta xizmat mashinasining bir kunlik hisoboti */
// optimisticConcurrency: bir vaqtda ikki kishi tahrirlasa, biri qayta urinadi (ma'lumot yo'qolmaydi)
@Schema({ timestamps: true, collection: 'daily_reports', optimisticConcurrency: true })
export class DailyReport {
  @Prop({ type: Types.ObjectId, ref: 'Vehicle', required: true })
  vehicleId: Types.ObjectId;

  /** Ish kuni 'YYYY-MM-DD' (Toshkent vaqti) */
  @Prop({ type: String, required: true })
  date: string;

  /** O'sha kungi ekipaj */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  crew: Types.ObjectId[];

  @Prop({ type: [ReportItemSchema], default: [] })
  items: ReportItem[];

  @Prop({ type: ReportTotalsSchema, default: () => ({}) })
  totals: ReportTotals;

  /** Ekipajdan kimlar hisobotni yakunladi */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  submittedBy: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type DailyReportDocument = HydratedDocument<DailyReport>;
export const DailyReportSchema = SchemaFactory.createForClass(DailyReport);

DailyReportSchema.index(
  { vehicleId: 1, date: 1 },
  { unique: true, partialFilterExpression: { deletedAt: { $type: 'null' } } },
);
DailyReportSchema.index({ date: 1 });
DailyReportSchema.index({ crew: 1, date: 1 });
