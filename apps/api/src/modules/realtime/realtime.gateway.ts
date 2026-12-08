import { Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UserScope } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { PORTAL_COOKIES } from '../../common/constants/portal-cookies.js';
import { ACCESS_TOKEN_COOKIE } from '../../common/guards/jwt-auth.guard.js';
import { AccessTokenPayload } from '../../common/types/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  QrSessionsService,
  TABLE_SESSION_COOKIE,
} from '../qr-sessions/qr-sessions.service.js';
import { RoleName } from '../rbac/rbac.constants.js';
import { RbacService } from '../rbac/rbac.service.js';

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      const allowed = (process.env.FRONTEND_URL ?? 'http://localhost:3000')
        .split(',')
        .map((o) => o.trim());
      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed'));
      }
    },
    credentials: true,
  },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly rbacService: RbacService,
    private readonly qrSessionsService: QrSessionsService,
  ) {}

  onModuleInit(): void {
    this.qrSessionsService.groupEvents.on(
      'group.event',
      (data: {
        restaurantId: string;
        event:
          | 'group.created'
          | 'group.joined'
          | 'group.invitation_revoked';
        payload: unknown;
        tableSessionId?: string;
      }) => {
        this.emitGroupEvent(
          data.restaurantId,
          data.event,
          data.payload,
          data.tableSessionId,
        );
      },
    );
  }

  async handleConnection(client: Socket): Promise<void> {
    const cookies = this.parseCookies(client.handshake.headers.cookie);
    const requestedPortal =
      (client.handshake.auth?.portal as string | undefined) ??
      (client.handshake.query?.portal as string | undefined);

    const accessToken =
      requestedPortal === 'kitchen'
        ? (cookies[PORTAL_COOKIES.kitchen.access] ?? cookies[ACCESS_TOKEN_COOKIE])
        : requestedPortal === 'manager'
          ? (cookies[PORTAL_COOKIES.manager.access] ??
            cookies[ACCESS_TOKEN_COOKIE])
          : (cookies[ACCESS_TOKEN_COOKIE] ??
            cookies[PORTAL_COOKIES.manager.access] ??
            cookies[PORTAL_COOKIES.kitchen.access]);
    const tableSessionToken = cookies[TABLE_SESSION_COOKIE];

    if (accessToken) {
      try {
        const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
          accessToken,
          {
            secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
            issuer: 'restovent-api',
            audience: 'restovent-web',
          },
        );

        const session = await this.prisma.authSession.findUnique({
          where: { id: payload.sid },
          select: { userId: true, revokedAt: true, expiresAt: true },
        });
        if (
          session &&
          session.userId === payload.sub &&
          session.revokedAt === null &&
          session.expiresAt > new Date() &&
          payload.scope === UserScope.RESTAURANT_STAFF
        ) {
          const membership = await this.prisma.restaurantUser.findFirst({
            where: {
              userId: payload.sub,
              isActive: true,
              restaurant: { status: 'ACTIVE' },
            },
            select: { restaurantId: true, branchId: true },
          });
          if (membership) {
            const authz = await this.rbacService.getUserAuthorizationContext(
              payload.sub,
              membership.restaurantId,
            );

            if (
              requestedPortal !== 'kitchen' &&
              authz.roles.includes(RoleName.RESTAURANT_MANAGER)
            ) {
              await client.join(`restaurant:${membership.restaurantId}:manager`);
              return;
            }

            if (
              authz.roles.includes(RoleName.KITCHEN_STAFF) &&
              membership.branchId
            ) {
              await client.join(
                `restaurant:${membership.restaurantId}:branch:${membership.branchId}:kitchen`,
              );
              return;
            }
          }
        }
      } catch {
        // Fall through to tableSessionToken check if present; otherwise disconnect below
      }
    }

    if (tableSessionToken) {
      try {
        const tableSession =
          await this.qrSessionsService.validateRawSessionToken(
            tableSessionToken,
          );
        await client.join(`session:${tableSession.sessionId}`);
        return;
      } catch {
        client.disconnect(true);
        return;
      }
    }

    this.logger.debug(`Rejected unauthenticated socket ${client.id}`);
    client.disconnect(true);
  }

  handleDisconnect(): void {
    // Socket.IO cleans up room memberships automatically
  }

  emitOrderCreated(restaurantId: string, payload: unknown): void {
    if (!this.server) return;
    this.server
      .to(`restaurant:${restaurantId}:manager`)
      .emit('order.created', payload);
  }

  emitKitchenOrderAccepted(
    restaurantId: string,
    branchId: string,
    payload: unknown,
  ): void {
    if (!this.server) return;
    this.server
      .to(`restaurant:${restaurantId}:branch:${branchId}:kitchen`)
      .emit('kitchen.order_accepted', payload);
  }

  emitOrderStatusUpdated(
    restaurantId: string,
    tableSessionId: string,
    payload: unknown,
    branchId?: string,
  ): void {
    if (!this.server) return;
    this.server
      .to(`restaurant:${restaurantId}:manager`)
      .emit('order.status_updated', payload);
    if (branchId) {
      this.server
        .to(`restaurant:${restaurantId}:branch:${branchId}:kitchen`)
        .emit('order.status_updated', payload);
    }
    this.server
      .to(`session:${tableSessionId}`)
      .emit('order.status_updated', payload);
  }

  emitGroupEvent(
    restaurantId: string,
    event:
      | 'group.created'
      | 'group.joined'
      | 'group.invitation_revoked'
      | 'group.capacity_changed'
      | 'group.bill_generated'
      | 'group.payment_completed'
      | 'group.session_closed',
    payload: unknown,
    tableSessionId?: string,
  ): void {
    if (!this.server) return;
    this.server.to(`restaurant:${restaurantId}:manager`).emit(event, payload);
    if (tableSessionId) {
      this.server.to(`session:${tableSessionId}`).emit(event, payload);
    }
  }

  private parseCookies(
    cookieHeader: string | undefined,
  ): Record<string, string> {
    if (!cookieHeader) return {};
    const result: Record<string, string> = {};
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
    return result;
  }
}
