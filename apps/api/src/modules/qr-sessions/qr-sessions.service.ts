import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { RestaurantStatus, TableSessionStatus } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';

export const TABLE_SESSION_COOKIE = 'rv_table_session';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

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
  expiresAt: Date | null;
}

@Injectable()
export class QrSessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveQrToken(restaurantSlug: string, rawQrToken: string): Promise<{
    session: ValidatedTableSession;
    rawSessionToken: string;
    resumed: boolean;
  }> {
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

    const rawSessionToken = randomBytes(48).toString('hex');
    const sessionTokenHash = this.hashToken(rawSessionToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    const { dbSession, resumed } = await this.prisma.$transaction(
      async (tx) => {
        // Row-level lock on the table prevents duplicate active sessions on simultaneous scans
        await tx.$executeRawUnsafe(
          'SELECT id FROM tables WHERE id = ? FOR UPDATE',
          qrToken.tableId,
        );

        const existingActive = await tx.tableSession.findFirst({
          where: {
            tableId: qrToken.tableId,
            status: TableSessionStatus.ACTIVE,
          },
          orderBy: { startedAt: 'desc' },
        });

        if (existingActive) {
          if (existingActive.expiresAt && existingActive.expiresAt <= now) {
            await tx.tableSession.update({
              where: { id: existingActive.id },
              data: { status: TableSessionStatus.EXPIRED },
            });
          } else {
            const updated = await tx.tableSession.update({
              where: { id: existingActive.id },
              data: {
                sessionToken: sessionTokenHash,
                lastActiveAt: now,
                expiresAt,
              },
            });
            return { dbSession: updated, resumed: true };
          }
        }

        const created = await tx.tableSession.create({
          data: {
            restaurantId: restaurant.id,
            branchId: qrToken.table.branchId,
            tableId: qrToken.tableId,
            qrTokenId: qrToken.id,
            sessionToken: sessionTokenHash,
            status: TableSessionStatus.ACTIVE,
            startedAt: now,
            lastActiveAt: now,
            expiresAt,
          },
        });

        return { dbSession: created, resumed: false };
      },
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
        expiresAt: dbSession.expiresAt,
      },
      rawSessionToken,
      resumed,
    };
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
    const session = await this.prisma.tableSession.findUnique({
      where: { sessionToken: tokenHash },
      include: {
        restaurant: { select: { id: true, slug: true, name: true, status: true } },
        branch: { select: { id: true, name: true, isActive: true } },
        table: { select: { id: true, tableNumber: true, name: true, isActive: true } },
      },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid table session');
    }

    if (session.status !== TableSessionStatus.ACTIVE) {
      throw new UnauthorizedException(
        `Table session is ${session.status.toLowerCase()}`,
      );
    }

    const now = new Date();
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
      expiresAt: session.expiresAt,
    };
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
