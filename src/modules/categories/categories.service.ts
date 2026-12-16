import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditAction, AuditEntity, CategoryKind } from '../../common/enums';
import { DomainError } from '../../common/errors';
import { escapeRegex } from '../../common/text.util';
import { Category } from '../../database/schemas';
import { AuditService } from '../audit/audit.service';

const DEFAULT_CATEGORIES: Array<Pick<Category, 'name' | 'kind' | 'availableForEmployee'>> = [
  { name: 'Benzin/Gaz', kind: CategoryKind.Expense, availableForEmployee: true },
  { name: 'Kimyo/Shampun', kind: CategoryKind.Expense, availableForEmployee: true },
  { name: 'Suv', kind: CategoryKind.Expense, availableForEmployee: true },
  { name: 'Remont', kind: CategoryKind.Expense, availableForEmployee: true },
  { name: 'Jihoz', kind: CategoryKind.Expense, availableForEmployee: false },
  { name: 'Ijara', kind: CategoryKind.Expense, availableForEmployee: false },
  { name: 'Kommunal', kind: CategoryKind.Expense, availableForEmployee: false },
  { name: 'Boshqa', kind: CategoryKind.Expense, availableForEmployee: true },
  { name: 'Boshqa kirim', kind: CategoryKind.Income, availableForEmployee: false },
];

type Id = Types.ObjectId | string;

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name) private readonly model: Model<Category>,
    private readonly audit: AuditService,
  ) {}

  /** Standart kategoriyalarni qo'shadi; admin o'zgartirganlarini qayta yozmaydi */
  async ensureDefaults(): Promise<void> {
    await this.model.bulkWrite(
      DEFAULT_CATEGORIES.map((c, i) => ({
        updateOne: {
          filter: { kind: c.kind, name: c.name },
          update: { $setOnInsert: { ...c, order: i, isActive: true } },
          upsert: true,
        },
      })),
    );
  }

  listActive(kind: CategoryKind, forEmployee = false) {
    const filter: Record<string, unknown> = { kind, isActive: true };
    if (forEmployee) filter.availableForEmployee = true;
    return this.model.find(filter).sort({ order: 1, name: 1 }).lean();
  }

  listAll(kind: CategoryKind) {
    return this.model.find({ kind }).sort({ isActive: -1, order: 1, name: 1 }).lean();
  }

  async create(name: string, kind: CategoryKind, actorId: Id) {
    const exists = await this.model.exists({
      kind,
      name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
    });
    if (exists) throw new DomainError(`"${name}" kategoriyasi allaqachon bor.`);
    const last = await this.model.findOne({ kind }).sort({ order: -1 }).lean();
    const doc = await this.model.create({
      name,
      kind,
      availableForEmployee: false,
      order: (last?.order ?? 0) + 1,
    });
    await this.log(doc._id, null, doc, actorId, `Kategoriya qo'shildi: ${name}`);
    return doc.toObject();
  }

  async toggle(id: Id, field: 'isActive' | 'availableForEmployee', actorId: Id) {
    const doc = await this.model.findById(id);
    if (!doc) throw new DomainError('Kategoriya topilmadi.');
    const before = doc.toObject();
    doc[field] = !doc[field];
    await doc.save();
    await this.log(doc._id, before, doc, actorId, `${doc.name}: ${field} = ${doc[field]}`);
    return doc.toObject();
  }

  private async log(entityId: Types.ObjectId, before: unknown, after: unknown, actorId: Id, summary: string) {
    await this.audit.log({
      entity: AuditEntity.Category,
      entityId,
      action: before ? AuditAction.Update : AuditAction.Create,
      before,
      after,
      userId: new Types.ObjectId(String(actorId)),
      summary,
    });
  }
}
