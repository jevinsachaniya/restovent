import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, RestaurantStatus, TableSessionStatus } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';

export const TABLE_SESSION_COOKIE = 'rv_table_session';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const INVITATION_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface ValidatedTableSession {
  sessionId: string;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  branchId: string;
  branchName: string;
  tableId: string;
  tableNumber: string;
  tableName: string | null;
  tableCapacity: number;
  groupCode: string;
  guestCount: number;
  isGroupOwner: boolean;
  expiresAt: Date | null;
}

export interface TableOccupancySummary {
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  branchId: string;
  branchName: string;
  tableId: string;
  tableNumber: string;
  tableName: string | null;
  capacity: number;
  allocatedSeats: number;
  availableSeats: number;
  activeGroupCount: number;
}

@Injectable()
export class QrSessionsService {
  public readonly groupEvents = new EventEmitter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  private emitGroup(
    restaurantId: string,
    event:
      | 'group.created'
      | 'group.joined'
      | 'group.invitation_revoked',
    payload: unknown,
    tableSessionId?: string,
  ) {
    this.groupEvents.emit('group.event', {
      restaurantId,
      event,
      payload,
      tableSessionId,
    });
  }

  async inspectQrToken(
    restaurantSlug: string,
    rawQrToken: string,
    rawSessionToken?: string,
  ): Promise<
    | {
        resumed: true;
        requiresChoice: false;
        session: ValidatedTableSession;
      }
    | {
        resumed: false;
        requiresChoice: true;
        table: TableOccupancySummary;
      }
  > {
    const { restaurant, qrToken } = await this.validateQrAccess(
      restaurantSlug,
      rawQrToken,
    );

    if (rawSessionToken) {
      try {
        const existing = await this.validateRawSessionToken(rawSessionToken);
        if (
          existing.restaurantId === restaurant.id &&
          existing.tableId === qrToken.tableId
        ) {
          return {
            resumed: true,
            requiresChoice: false,
            session: existing,
          };
        }
      } catch {
        // Invalid/expired/other-table cookie -> fall through to choice screen
      }
    }

    const now = new Date();
    const capacityState = await this.prisma.$transaction(async (tx) =>
      this.getTableCapacityStateTx(tx, qrToken.tableId, now, false),
    );

    return {
      resumed: false,
      requiresChoice: true,
      table: {
        restaurantId: restaurant.id,
        restaurantSlug: restaurant.slug,
        restaurantName: restaurant.name,
        branchId: qrToken.table.branch.id,
        branchName: qrToken.table.branch.name,
        tableId: qrToken.table.id,
        tableNumber: qrToken.table.tableNumber,
        tableName: qrToken.table.name,
        capacity: capacityState.capacity,
        allocatedSeats: capacityState.allocatedSeats,
        availableSeats: capacityState.availableSeats,
        activeGroupCount: capacityState.activeSessions.length,
      },
    };
  }

  async resolveQrToken(
    restaurantSlug: string,
    rawQrToken: string,
    rawSessionToken?: string,
    guestCount = 1,
  ): Promise<{
    session: ValidatedTableSession;
    rawSessionToken: string;
    resumed: boolean;
    invitationCode?: string;
  }> {
    const { restaurant, qrToken } = await this.validateQrAccess(
      restaurantSlug,
      rawQrToken,
    );

    if (rawSessionToken) {
      try {
        const existing = await this.validateRawSessionToken(rawSessionToken);
        if (
          existing.restaurantId === restaurant.id &&
          existing.tableId === qrToken.tableId
        ) {
          return {
            session: existing,
            rawSessionToken,
            resumed: true,
          };
        }
      } catch {
        // Invalid or expired cookie -> create a new separate group session
      }
    }

    const created = await this.startSeparateGroup(
      restaurantSlug,
      rawQrToken,
      guestCount,
    );
    return {
      session: created.session,
      rawSessionToken: created.rawSessionToken,
      resumed: false,
      invitationCode: created.invitationCode,
    };
  }

  async startSeparateGroup(
    restaurantSlug: string,
    rawQrToken: string,
    guestCount: number,
    ipAddress?: string,
  ): Promise<{
    session: ValidatedTableSession;
    rawSessionToken: string;
    invitationCode: string;
    invitationExpiresAt: Date;
  }> {
    if (!Number.isInteger(guestCount) || guestCount < 1) {
      throw new BadRequestException('Guest count must be at least 1');
    }

    const { restaurant, qrToken } = await this.validateQrAccess(
      restaurantSlug,
      rawQrToken,
    );

    const rawSessionToken = randomBytes(48).toString('hex');
    const sessionTokenHash = this.hashToken(rawSessionToken);
    const rawInvitationCode = this.generateInvitationCode();
    const invitationCodeHash = this.hashToken(rawInvitationCode);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    const { dbSession, allocatedSeatsAfter, capacity } =
      await this.prisma.$transaction(async (tx) => {
        const state = await this.getTableCapacityStateTx(
          tx,
          qrToken.tableId,
          now,
          true,
        );

        if (guestCount > state.availableSeats) {
          throw new ConflictException(
            `Not enough seats available on Table ${qrToken.table.tableNumber}. Remaining capacity: ${state.availableSeats}`,
          );
        }

        const groupCode = this.nextGroupCode(
          state.activeSessions.map((s) => s.groupCode),
        );

        const created = await tx.tableSession.create({
          data: {
            restaurantId: restaurant.id,
            branchId: qrToken.table.branchId,
            tableId: qrToken.tableId,
            qrTokenId: qrToken.id,
            sessionToken: sessionTokenHash,
            groupCode,
            guestCount,
            status: TableSessionStatus.ACTIVE,
            startedAt: now,
            lastActiveAt: now,
            expiresAt,
          },
        });

        await tx.tableSessionCredential.create({
          data: {
            tableSessionId: created.id,
            tokenHash: sessionTokenHash,
            isOwner: true,
            lastActiveAt: now,
          },
        });

        await tx.groupInvitation.create({
          data: {
            restaurantId: restaurant.id,
            branchId: qrToken.table.branchId,
            tableId: qrToken.tableId,
            tableSessionId: created.id,
            codeHash: invitationCodeHash,
            isActive: true,
            expiresAt,
          },
        });

        return {
          dbSession: created,
          allocatedSeatsAfter: state.allocatedSeats + guestCount,
          capacity: state.capacity,
        };
      });

    await this.auditLog.log({
      restaurantId: restaurant.id,
      actorUserId: null,
      action: 'GROUP_SESSION_STARTED',
      entityType: 'TableSession',
      entityId: dbSession.id,
      afterState: {
        tableId: qrToken.tableId,
        tableNumber: qrToken.table.tableNumber,
        groupCode: dbSession.groupCode,
        guestCount,
        allocatedSeats: allocatedSeatsAfter,
        capacity,
      },
      ipAddress,
    });

    this.emitGroup(
      restaurant.id,
      'group.created',
      {
        sessionId: dbSession.id,
        tableId: qrToken.tableId,
        tableNumber: qrToken.table.tableNumber,
        branchId: qrToken.table.branchId,
        groupCode: dbSession.groupCode,
        guestCount,
        allocatedSeats: allocatedSeatsAfter,
        availableSeats: Math.max(0, capacity - allocatedSeatsAfter),
      },
      dbSession.id,
    );

    return {
      session: {
        sessionId: dbSession.id,
        restaurantId: restaurant.id,
        restaurantSlug: restaurant.slug,
        restaurantName: restaurant.name,
        branchId: qrToken.table.branch.id,
        branchName: qrToken.table.branch.name,
        tableId: qrToken.table.id,
        tableNumber: qrToken.table.tableNumber,
        tableName: qrToken.table.name,
        tableCapacity: capacity,
        groupCode: dbSession.groupCode,
        guestCount: dbSession.guestCount,
        isGroupOwner: true,
        expiresAt: dbSession.expiresAt,
      },
      rawSessionToken,
      invitationCode: rawInvitationCode,
      invitationExpiresAt: expiresAt,
    };
  }

  async joinExistingGroup(
    restaurantSlug: string,
    rawQrToken: string,
    rawInvitationCode: string,
    additionalGuests = 0,
    ipAddress?: string,
  ): Promise<{
    session: ValidatedTableSession;
    rawSessionToken: string;
  }> {
    if (!Number.isInteger(additionalGuests) || additionalGuests < 0) {
      throw new BadRequestException(
        'Additional guests must be a non-negative integer',
      );
    }

    const normalizedCode = this.normalizeInvitationCode(rawInvitationCode);
    if (normalizedCode.length < 6) {
      throw new UnauthorizedException(
        'Invalid, expired, or revoked group invitation code',
      );
    }

    const { restaurant, qrToken } = await this.validateQrAccess(
      restaurantSlug,
      rawQrToken,
    );

    const codeHash = this.hashToken(normalizedCode);
    const rawSessionToken = randomBytes(48).toString('hex');
    const sessionTokenHash = this.hashToken(rawSessionToken);
    const now = new Date();

    let joinedResult: {
      dbSession: {
        id: string;
        groupCode: string;
        guestCount: number;
        expiresAt: Date | null;
      };
      allocatedSeatsAfter: number;
      capacity: number;
    };

    try {
      joinedResult = await this.prisma.$transaction(async (tx) => {
        const state = await this.getTableCapacityStateTx(
          tx,
          qrToken.tableId,
          now,
          true,
        );

        const invitation = await tx.groupInvitation.findUnique({
          where: { codeHash },
          include: {
            tableSession: true,
          },
        });

        if (
          !invitation ||
          invitation.restaurantId !== restaurant.id ||
          invitation.branchId !== qrToken.table.branchId ||
          invitation.tableId !== qrToken.tableId ||
          !invitation.isActive ||
          invitation.revokedAt !== null ||
          invitation.expiresAt <= now ||
          invitation.tableSession.status !== TableSessionStatus.ACTIVE ||
          (invitation.tableSession.expiresAt !== null &&
            invitation.tableSession.expiresAt <= now)
        ) {
          throw new UnauthorizedException(
            'Invalid, expired, or revoked group invitation code',
          );
        }

        if (additionalGuests > state.availableSeats) {
          throw new ConflictException(
            `Not enough seats available on Table ${qrToken.table.tableNumber}. Remaining capacity: ${state.availableSeats}`,
          );
        }

        const updatedSession = await tx.tableSession.update({
          where: { id: invitation.tableSessionId },
          data: {
            ...(additionalGuests > 0
              ? { guestCount: { increment: additionalGuests } }
              : {}),
            lastActiveAt: now,
          },
          select: {
            id: true,
            groupCode: true,
            guestCount: true,
            expiresAt: true,
          },
        });

        await tx.tableSessionCredential.create({
          data: {
            tableSessionId: updatedSession.id,
            tokenHash: sessionTokenHash,
            isOwner: false,
            lastActiveAt: now,
          },
        });

        return {
          dbSession: updatedSession,
          allocatedSeatsAfter: state.allocatedSeats + additionalGuests,
          capacity: state.capacity,
        };
      });
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        await this.auditLog.log({
          restaurantId: restaurant.id,
          actorUserId: null,
          action: 'GROUP_INVITATION_JOIN_FAILED',
          entityType: 'Table',
          entityId: qrToken.tableId,
          afterState: { tableNumber: qrToken.table.tableNumber },
          ipAddress,
        });
      }
      throw err;
    }

    await this.auditLog.log({
      restaurantId: restaurant.id,
      actorUserId: null,
      action: 'GROUP_INVITATION_JOINED',
      entityType: 'TableSession',
      entityId: joinedResult.dbSession.id,
      afterState: {
        tableId: qrToken.tableId,
        groupCode: joinedResult.dbSession.groupCode,
        additionalGuests,
        guestCount: joinedResult.dbSession.guestCount,
      },
      ipAddress,
    });

    this.emitGroup(
      restaurant.id,
      'group.joined',
      {
        sessionId: joinedResult.dbSession.id,
        tableId: qrToken.tableId,
        tableNumber: qrToken.table.tableNumber,
        branchId: qrToken.table.branchId,
        groupCode: joinedResult.dbSession.groupCode,
        guestCount: joinedResult.dbSession.guestCount,
        allocatedSeats: joinedResult.allocatedSeatsAfter,
        availableSeats: Math.max(
          0,
          joinedResult.capacity - joinedResult.allocatedSeatsAfter,
        ),
      },
      joinedResult.dbSession.id,
    );

    return {
      session: {
        sessionId: joinedResult.dbSession.id,
        restaurantId: restaurant.id,
        restaurantSlug: restaurant.slug,
        restaurantName: restaurant.name,
        branchId: qrToken.table.branch.id,
        branchName: qrToken.table.branch.name,
        tableId: qrToken.table.id,
        tableNumber: qrToken.table.tableNumber,
        tableName: qrToken.table.name,
        tableCapacity: joinedResult.capacity,
        groupCode: joinedResult.dbSession.groupCode,
        guestCount: joinedResult.dbSession.guestCount,
        isGroupOwner: false,
        expiresAt: joinedResult.dbSession.expiresAt,
      },
      rawSessionToken,
    };
  }

  async listGroupInvitations(session: ValidatedTableSession) {
    return this.prisma.groupInvitation.findMany({
      where: {
        tableSessionId: session.sessionId,
        restaurantId: session.restaurantId,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        isActive: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
  }

  async createGroupInvitation(
    session: ValidatedTableSession,
    ipAddress?: string,
  ) {
    if (!session.isGroupOwner) {
      throw new ForbiddenException(
        'Only the group creator can generate new invitation codes',
      );
    }

    const rawCode = this.generateInvitationCode();
    const codeHash = this.hashToken(rawCode);
    const now = new Date();
    const expiresAt =
      session.expiresAt ?? new Date(now.getTime() + SESSION_TTL_MS);

    const created = await this.prisma.groupInvitation.create({
      data: {
        restaurantId: session.restaurantId,
        branchId: session.branchId,
        tableId: session.tableId,
        tableSessionId: session.sessionId,
        codeHash,
        isActive: true,
        expiresAt,
      },
      select: {
        id: true,
        isActive: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await this.auditLog.log({
      restaurantId: session.restaurantId,
      actorUserId: null,
      action: 'GROUP_INVITATION_CREATED',
      entityType: 'GroupInvitation',
      entityId: created.id,
      afterState: {
        sessionId: session.sessionId,
        groupCode: session.groupCode,
      },
      ipAddress,
    });

    return {
      ...created,
      invitationCode: rawCode,
    };
  }

  async revokeGroupInvitationByCustomer(
    session: ValidatedTableSession,
    invitationId: string,
    ipAddress?: string,
  ) {
    if (!session.isGroupOwner) {
      throw new ForbiddenException(
        'Only the group creator can revoke invitation codes',
      );
    }

    const existing = await this.prisma.groupInvitation.findFirst({
      where: {
        id: invitationId,
        tableSessionId: session.sessionId,
        restaurantId: session.restaurantId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Group invitation not found');
    }

    const now = new Date();
    await this.prisma.groupInvitation.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        revokedAt: now,
      },
    });

    await this.auditLog.log({
      restaurantId: session.restaurantId,
      actorUserId: null,
      action: 'GROUP_INVITATION_REVOKED',
      entityType: 'GroupInvitation',
      entityId: existing.id,
      afterState: {
        sessionId: session.sessionId,
        groupCode: session.groupCode,
      },
      ipAddress,
    });

    this.emitGroup(
      session.restaurantId,
      'group.invitation_revoked',
      {
        sessionId: session.sessionId,
        invitationId: existing.id,
        groupCode: session.groupCode,
      },
      session.sessionId,
    );

    return { success: true };
  }

  async validateSessionFromRequest(
    req: Request,
  ): Promise<ValidatedTableSession> {
    const rawToken = req.cookies?.[TABLE_SESSION_COOKIE] as string | undefined;
    return this.validateRawSessionToken(rawToken);
  }

  async validateRawSessionToken(
    rawToken: string | undefined,
  ): Promise<ValidatedTableSession> {
    if (!rawToken || rawToken.trim().length < 32) {
      throw new UnauthorizedException('Active table session required');
    }

    const tokenHash = this.hashToken(rawToken.trim());
    const now = new Date();

    const cred = await this.prisma.tableSessionCredential.findUnique({
      where: { tokenHash },
      include: {
        tableSession: {
          include: {
            restaurant: {
              select: { id: true, slug: true, name: true, status: true },
            },
            branch: { select: { id: true, name: true, isActive: true } },
            table: {
              select: {
                id: true,
                tableNumber: true,
                name: true,
                capacity: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    let session = cred?.tableSession ?? null;
    let isGroupOwner = cred?.isOwner ?? false;

    if (cred && cred.revokedAt !== null) {
      throw new UnauthorizedException('Table session credential revoked');
    }

    if (!session) {
      // Backward-compatible fallback for pre-migration sessions
      session = await this.prisma.tableSession.findUnique({
        where: { sessionToken: tokenHash },
        include: {
          restaurant: {
            select: { id: true, slug: true, name: true, status: true },
          },
          branch: { select: { id: true, name: true, isActive: true } },
          table: {
            select: {
              id: true,
              tableNumber: true,
              name: true,
              capacity: true,
              isActive: true,
            },
          },
        },
      });
      isGroupOwner = true;
    }

    if (!session) {
      throw new UnauthorizedException('Invalid table session');
    }

    if (session.status !== TableSessionStatus.ACTIVE) {
      throw new UnauthorizedException(
        `Table session is ${session.status.toLowerCase()}`,
      );
    }

    if (session.expiresAt && session.expiresAt <= now) {
      await this.prisma.tableSession.update({
        where: { id: session.id },
        data: { status: TableSessionStatus.EXPIRED },
      });
      throw new UnauthorizedException('Table session has expired');
    }

    if (
      session.restaurant.status !== RestaurantStatus.ACTIVE ||
      !session.branch.isActive ||
      !session.table.isActive
    ) {
      throw new UnauthorizedException('Table or restaurant is no longer active');
    }

    if (cred) {
      await this.prisma.tableSessionCredential.update({
        where: { id: cred.id },
        data: { lastActiveAt: now },
      });
    }

    await this.prisma.tableSession.update({
      where: { id: session.id },
      data: { lastActiveAt: now },
    });

    return {
      sessionId: session.id,
      restaurantId: session.restaurant.id,
      restaurantSlug: session.restaurant.slug,
      restaurantName: session.restaurant.name,
      branchId: session.branch.id,
      branchName: session.branch.name,
      tableId: session.table.id,
      tableNumber: session.table.tableNumber,
      tableName: session.table.name,
      tableCapacity: session.table.capacity,
      groupCode: session.groupCode,
      guestCount: session.guestCount,
      isGroupOwner,
      expiresAt: session.expiresAt,
    };
  }

  private async validateQrAccess(restaurantSlug: string, rawQrToken: string) {
    if (!rawQrToken || rawQrToken.trim().length < 16) {
      throw new UnauthorizedException('Invalid QR token');
    }

    const restaurant = await this.prisma.restaurant.findFirst({
      where: {
        slug: restaurantSlug,
        status: RestaurantStatus.ACTIVE,
      },
      select: { id: true, slug: true, name: true },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found or inactive');
    }

    const tokenHash = this.hashToken(rawQrToken.trim());
    const qrToken = await this.prisma.qrToken.findUnique({
      where: { token: tokenHash },
      include: {
        table: {
          include: {
            branch: { select: { id: true, name: true, isActive: true } },
          },
        },
      },
    });

    if (
      !qrToken ||
      qrToken.restaurantId !== restaurant.id ||
      !qrToken.isActive ||
      qrToken.revokedAt !== null ||
      !qrToken.table.isActive ||
      !qrToken.table.branch.isActive
    ) {
      throw new UnauthorizedException('Invalid or revoked QR code');
    }

    return { restaurant, qrToken };
  }

  private async getTableCapacityStateTx(
    tx: Prisma.TransactionClient,
    tableId: string,
    now: Date,
    lockTableRow: boolean,
  ) {
    if (lockTableRow) {
      await tx.$executeRawUnsafe(
        'SELECT id FROM tables WHERE id = ? FOR UPDATE',
        tableId,
      );
    }

    const table = await tx.table.findUniqueOrThrow({
      where: { id: tableId },
      select: { id: true, capacity: true },
    });

    await tx.tableSession.updateMany({
      where: {
        tableId,
        status: TableSessionStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      data: { status: TableSessionStatus.EXPIRED },
    });

    const activeSessions = await tx.tableSession.findMany({
      where: {
        tableId,
        status: TableSessionStatus.ACTIVE,
      },
      select: {
        id: true,
        groupCode: true,
        guestCount: true,
      },
      orderBy: { startedAt: 'asc' },
    });

    const allocatedSeats = activeSessions.reduce(
      (sum, s) => sum + s.guestCount,
      0,
    );
    const availableSeats = Math.max(0, table.capacity - allocatedSeats);

    return {
      capacity: table.capacity,
      activeSessions,
      allocatedSeats,
      availableSeats,
    };
  }

  private nextGroupCode(existingCodes: string[]): string {
    const used = new Set(existingCodes);
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < letters.length; i++) {
      const candidate = `Group ${letters[i]}`;
      if (!used.has(candidate)) return candidate;
    }
    return `Group ${existingCodes.length + 1}`;
  }

  private generateInvitationCode(): string {
    const bytes = randomBytes(8);
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += INVITATION_ALPHABET[bytes[i]! % INVITATION_ALPHABET.length];
    }
    return code;
  }

  private normalizeInvitationCode(raw: string): string {
    return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
