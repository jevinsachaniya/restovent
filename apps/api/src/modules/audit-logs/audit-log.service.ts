import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface AuditLogInput {
  restaurantId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  reason?: string | null;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
}

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        restaurantId: input.restaurantId ?? null,
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        reason: input.reason ?? null,
        beforeState:
          input.beforeState !== undefined
            ? (input.beforeState as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        afterState:
          input.afterState !== undefined
            ? (input.afterState as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        ipAddress: input.ipAddress?.slice(0, 45) ?? null,
      },
    });
  }
}
