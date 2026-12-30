import type { Prisma } from '@prisma/client';
import type { Staff } from './auth';
import type { Tx } from './prisma';

export function audit(tx: Tx, by: Staff, action: string, entity: string, entityId: string, data: Prisma.InputJsonValue = {}) {
  return tx.auditLog.create({ data: { restaurantId: by.rid, userId: by.userId, userName: by.name, action, entity, entityId, data } });
}
