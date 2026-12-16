import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditAction, AuditEntity } from '../../common/enums';
import { AuditLog } from '../../database/schemas';

export interface AuditInput {
  entity: AuditEntity;
  entityId: Types.ObjectId;
  action: AuditAction;
  before?: unknown;
  after?: unknown;
  userId?: Types.ObjectId | null;
  summary?: string | null;
}

/** Har bir create/update/delete shu yerga yoziladi */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  async log(input: AuditInput): Promise<void> {
    try {
      await this.model.create({
        entity: input.entity,
        entityId: input.entityId,
        action: input.action,
        before: toPlain(input.before),
        after: toPlain(input.after),
        userId: input.userId ?? null,
        summary: input.summary ?? null,
      });
    } catch (err) {
      // audit yozilmay qolsa ham asosiy amal to'xtamasligi kerak
      this.logger.error(`Audit yozilmadi: ${(err as Error).message}`);
    }
  }

  findForEntity(entity: AuditEntity, entityId: Types.ObjectId, limit = 20) {
    return this.model.find({ entity, entityId }).sort({ at: -1 }).limit(limit).lean();
  }
}

function toPlain(value: unknown): Record<string, unknown> | null {
  if (value == null) return null;
  const v = value as { toObject?: () => Record<string, unknown> };
  return typeof v.toObject === 'function' ? v.toObject() : (value as Record<string, unknown>);
}
