import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TableSessionStatus } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { CreateTableDto, UpdateTableDto } from './dto/tables.dto.js';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(restaurantId: string) {
    const tables = await this.prisma.table.findMany({
      where: { restaurantId },
      orderBy: [{ branchId: 'asc' }, { tableNumber: 'asc' }],
      include: {
        branch: { select: { id: true, name: true, code: true, isActive: true } },
        qrTokens: {
          where: { isActive: true, revokedAt: null },
          select: { id: true, isActive: true, createdAt: true },
        },
        sessions: {
          where: { status: TableSessionStatus.ACTIVE },
          orderBy: { startedAt: 'asc' },
          select: {
            id: true,
            groupCode: true,
            guestCount: true,
            status: true,
            startedAt: true,
            lastActiveAt: true,
            expiresAt: true,
            _count: { select: { orders: true, invitations: true } },
            bill: {
              select: {
                id: true,
                billNumber: true,
                grandTotal: true,
                paidAmount: true,
                paymentStatus: true,
                billStatus: true,
              },
            },
            invitations: {
              where: { isActive: true, revokedAt: null },
              select: { id: true, expiresAt: true, createdAt: true },
            },
          },
        },
      },
    });

    return tables.map((table) => {
      const allocatedSeats = table.sessions.reduce(
        (sum, s) => sum + s.guestCount,
        0,
      );
      const availableSeats = Math.max(0, table.capacity - allocatedSeats);
      return {
        ...table,
        allocatedSeats,
        availableSeats,
        activeGroupCount: table.sessions.length,
      };
    });
  }

  async create(
    restaurantId: string,
    dto: CreateTableDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);

    const normalizedNumber = dto.tableNumber.trim();
    const existing = await this.prisma.table.findUnique({
      where: {
        branchId_tableNumber: {
          branchId: dto.branchId,
          tableNumber: normalizedNumber,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        `Table "${normalizedNumber}" already exists in this branch`,
      );
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { slug: true },
    });

    const rawToken = this.generateRawQrToken();
    const tokenHash = this.hashToken(rawToken);

    const created = await this.prisma.$transaction(async (tx) => {
      const table = await tx.table.create({
        data: {
          restaurantId,
          branchId: dto.branchId,
          tableNumber: normalizedNumber,
          name: dto.name?.trim() ?? null,
          capacity: dto.capacity ?? 4,
          isActive: true,
        },
      });

      await tx.qrToken.create({
        data: {
          restaurantId,
          tableId: table.id,
          token: tokenHash,
          rawToken,
          isActive: true,
        },
      });

      return table;
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TABLE_CREATED',
      entityType: 'Table',
      entityId: created.id,
      afterState: {
        branchId: created.branchId,
        tableNumber: created.tableNumber,
        name: created.name,
      },
      ipAddress,
    });

    const qrScanUrl = this.buildQrScanUrl(restaurant.slug, rawToken);
    const qrCodeDataUrl = await QRCode.toDataURL(qrScanUrl, { width: 320 });

    return {
      table: created,
      qrToken: rawToken,
      qrScanUrl,
      qrCodeDataUrl,
    };
  }

  async update(
    restaurantId: string,
    tableId: string,
    dto: UpdateTableDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Table not found');
    }

    const targetBranchId = dto.branchId ?? existing.branchId;
    if (dto.branchId) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
    }

    const targetNumber = dto.tableNumber?.trim() ?? existing.tableNumber;
    if (
      targetBranchId !== existing.branchId ||
      targetNumber !== existing.tableNumber
    ) {
      const conflict = await this.prisma.table.findUnique({
        where: {
          branchId_tableNumber: {
            branchId: targetBranchId,
            tableNumber: targetNumber,
          },
        },
        select: { id: true },
      });
      if (conflict && conflict.id !== tableId) {
        throw new ConflictException(
          `Table "${targetNumber}" already exists in this branch`,
        );
      }
    }

    const updated = await this.prisma.table.update({
      where: { id: tableId },
      data: {
        ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
        ...(dto.tableNumber !== undefined ? { tableNumber: targetNumber } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TABLE_UPDATED',
      entityType: 'Table',
      entityId: tableId,
      beforeState: {
        tableNumber: existing.tableNumber,
        name: existing.name,
        isActive: existing.isActive,
      },
      afterState: {
        tableNumber: updated.tableNumber,
        name: updated.name,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async getQr(restaurantId: string, tableId: string) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
      include: {
        restaurant: { select: { slug: true } },
        qrTokens: {
          where: { isActive: true, revokedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!table) {
      throw new NotFoundException('Table not found');
    }

    let activeQr = table.qrTokens[0];
    let rawToken = activeQr?.rawToken ?? null;

    if (!activeQr || !rawToken) {
      rawToken = this.generateRawQrToken();
      const tokenHash = this.hashToken(rawToken);
      const now = new Date();
      activeQr = await this.prisma.$transaction(async (tx) => {
        await tx.qrToken.updateMany({
          where: { tableId, restaurantId, isActive: true },
          data: { isActive: false, revokedAt: now },
        });
        return tx.qrToken.create({
          data: {
            restaurantId,
            tableId,
            token: tokenHash,
            rawToken,
            isActive: true,
          },
        });
      });
    }

    const qrScanUrl = this.buildQrScanUrl(table.restaurant.slug, rawToken);
    const qrCodeDataUrl = await QRCode.toDataURL(qrScanUrl, { width: 320 });

    return {
      tableId,
      tableNumber: table.tableNumber,
      qrTokenId: activeQr.id,
      qrScanUrl,
      qrCodeDataUrl,
    };
  }

  async regenerateQr(
    restaurantId: string,
    tableId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
      include: { restaurant: { select: { slug: true } } },
    });
    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const rawToken = this.generateRawQrToken();
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const qrRecord = await this.prisma.$transaction(async (tx) => {
      await tx.qrToken.updateMany({
        where: { tableId, restaurantId, isActive: true },
        data: { isActive: false, revokedAt: now },
      });

      return tx.qrToken.create({
        data: {
          restaurantId,
          tableId,
          token: tokenHash,
          rawToken,
          isActive: true,
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'QR_TOKEN_REGENERATED',
      entityType: 'QrToken',
      entityId: qrRecord.id,
      afterState: { tableId },
      ipAddress,
    });

    const qrScanUrl = this.buildQrScanUrl(table.restaurant.slug, rawToken);
    const qrCodeDataUrl = await QRCode.toDataURL(qrScanUrl, { width: 320 });

    return {
      tableId,
      qrTokenId: qrRecord.id,
      qrToken: rawToken,
      qrScanUrl,
      qrCodeDataUrl,
    };
  }

  async revokeQr(
    restaurantId: string,
    tableId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
      select: { id: true },
    });
    if (!table) {
      throw new NotFoundException('Table not found');
    }

    await this.prisma.qrToken.updateMany({
      where: { tableId, restaurantId, isActive: true },
      data: { isActive: false, revokedAt: new Date() },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'QR_TOKEN_REVOKED',
      entityType: 'Table',
      entityId: tableId,
      ipAddress,
    });

    return { success: true };
  }

  async closeActiveSession(
    restaurantId: string,
    tableId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
      select: { id: true },
    });
    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const now = new Date();
    const activeIds = await this.prisma.tableSession.findMany({
      where: {
        tableId,
        restaurantId,
        status: TableSessionStatus.ACTIVE,
      },
      select: { id: true },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const closed = await tx.tableSession.updateMany({
        where: {
          tableId,
          restaurantId,
          status: TableSessionStatus.ACTIVE,
        },
        data: {
          status: TableSessionStatus.CLOSED,
          closedAt: now,
          closedById: actorUserId,
        },
      });

      if (activeIds.length > 0) {
        await tx.groupInvitation.updateMany({
          where: {
            tableSessionId: { in: activeIds.map((s) => s.id) },
            isActive: true,
          },
          data: {
            isActive: false,
            revokedAt: now,
            revokedById: actorUserId,
          },
        });
      }

      return closed;
    });

    for (const s of activeIds) {
      this.realtime.emitGroupEvent(
        restaurantId,
        'group.session_closed',
        { sessionId: s.id, tableId },
        s.id,
      );
    }

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TABLE_SESSION_CLOSED',
      entityType: 'Table',
      entityId: tableId,
      afterState: { closedCount: result.count },
      ipAddress,
    });

    return { closedCount: result.count };
  }

  async getTableSessions(restaurantId: string, tableId: string) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    });
    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const sessions = await this.prisma.tableSession.findMany({
      where: { tableId, restaurantId },
      orderBy: { startedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        groupCode: true,
        guestCount: true,
        status: true,
        startedAt: true,
        lastActiveAt: true,
        expiresAt: true,
        closedAt: true,
        orders: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            subtotal: true,
            createdAt: true,
          },
        },
        bill: {
          select: {
            id: true,
            billNumber: true,
            grandTotal: true,
            paidAmount: true,
            paymentStatus: true,
            billStatus: true,
          },
        },
        invitations: {
          where: { isActive: true, revokedAt: null },
          select: { id: true, expiresAt: true, createdAt: true },
        },
      },
    });

    const activeSessions = sessions.filter(
      (s) => s.status === TableSessionStatus.ACTIVE,
    );
    const allocatedSeats = activeSessions.reduce(
      (sum, s) => sum + s.guestCount,
      0,
    );

    return {
      table: {
        id: table.id,
        tableNumber: table.tableNumber,
        name: table.name,
        capacity: table.capacity,
        allocatedSeats,
        availableSeats: Math.max(0, table.capacity - allocatedSeats),
        activeGroupCount: activeSessions.length,
        branch: table.branch,
      },
      activeGroups: activeSessions,
      history: sessions.filter((s) => s.status !== TableSessionStatus.ACTIVE),
    };
  }

  async revokeSessionInvitations(
    restaurantId: string,
    tableId: string,
    sessionId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const session = await this.prisma.tableSession.findFirst({
      where: { id: sessionId, tableId, restaurantId },
      select: { id: true, groupCode: true },
    });
    if (!session) {
      throw new NotFoundException('Group session not found for this table');
    }

    const now = new Date();
    const updated = await this.prisma.groupInvitation.updateMany({
      where: {
        tableSessionId: sessionId,
        restaurantId,
        isActive: true,
      },
      data: {
        isActive: false,
        revokedAt: now,
        revokedById: actorUserId,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'GROUP_INVITATIONS_REVOKED_BY_MANAGER',
      entityType: 'TableSession',
      entityId: sessionId,
      afterState: {
        tableId,
        groupCode: session.groupCode,
        revokedCount: updated.count,
      },
      ipAddress,
    });

    this.realtime.emitGroupEvent(
      restaurantId,
      'group.invitation_revoked',
      {
        sessionId,
        tableId,
        groupCode: session.groupCode,
      },
      sessionId,
    );

    return { revokedCount: updated.count };
  }

  private generateRawQrToken(): string {
    return randomBytes(32).toString('hex');
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private buildQrScanUrl(restaurantSlug: string, rawToken: string): string {
    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL')?.split(',')[0]?.trim() ||
      'http://localhost:3000';
    return `${frontendUrl}/customer/${restaurantSlug}?t=${rawToken}`;
  }

  private async assertBranchBelongsToRestaurant(
    restaurantId: string,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { restaurantId: true },
    });
    if (!branch || branch.restaurantId !== restaurantId) {
      throw new ForbiddenException('Branch does not belong to your restaurant');
    }
  }
}
