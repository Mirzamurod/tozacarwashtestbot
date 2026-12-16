import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ _id: false })
export class PayRule {
  /** Moyka narxi shu summagacha (shu summa ham kiradi). null = cheksiz */
  @Prop({ type: Number, default: null })
  maxPrice: number | null;

  /** Bitta mashina uchun ekipaj ulushi */
  @Prop({ type: Number, required: true })
  share: number;
}
export const PayRuleSchema = SchemaFactory.createForClass(PayRule);

export const SETTINGS_KEY = 'main';

/** Yagona hujjat (key = 'main') */
@Schema({ timestamps: true, collection: 'settings' })
export class Settings {
  @Prop({ type: String, required: true, unique: true, default: SETTINGS_KEY })
  key: string;

  @Prop({ type: [PayRuleSchema], default: [] })
  payRules: PayRule[];

  /** 'HH:mm' (Toshkent). null — o'chirilgan */
  @Prop({ type: String, default: '19:00' })
  reportReminderTime: string | null;

  @Prop({ type: String, default: '21:00' })
  secondReminderTime: string | null;

  @Prop({ type: String, default: '22:00' })
  adminDailySummaryTime: string | null;

  @Prop({ type: Number, default: 7 })
  inviteTtlDays: number;

  createdAt: Date;
  updatedAt: Date;
}

export type SettingsDocument = HydratedDocument<Settings>;
export const SettingsSchema = SchemaFactory.createForClass(Settings);
