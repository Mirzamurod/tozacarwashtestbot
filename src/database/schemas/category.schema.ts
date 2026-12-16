import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { CategoryKind } from '../../common/enums';

@Schema({ timestamps: true, collection: 'categories' })
export class Category {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, enum: Object.values(CategoryKind), required: true })
  kind: CategoryKind;

  /** Xodim ⛽ Xarajat menyusida ko'rinadimi */
  @Prop({ type: Boolean, default: false })
  availableForEmployee: boolean;

  @Prop({ type: Number, default: 0 })
  order: number;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type CategoryDocument = HydratedDocument<Category>;
export const CategorySchema = SchemaFactory.createForClass(Category);
CategorySchema.index({ kind: 1, name: 1 }, { unique: true });
