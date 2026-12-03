import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserScope } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RbacService } from '../../modules/rbac/rbac.service.js';
import {
  PORTAL_COOKIES,
  resolvePortalFromRequest,
} from '../constants/portal-cookies.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { AccessTokenPayload, AuthenticatedUser } from '../types/auth.types.js';

export const ACCESS_TOKEN_COOKIE = 'rv_access_token';
export const REFRESH_TOKEN_COOKIE = 'rv_refresh_token';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly rbacService: RbacService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        issuer: 'restovent-api',
        audience: 'restovent-web',
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sid },
      select: { id: true, userId: true, revokedAt: true, expiresAt: true },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('Session is invalid or revoked');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        scope: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }

    let restaurantId: string | null = null;
    let branchId: string | null = null;

    if (user.scope === UserScope.RESTAURANT_STAFF) {
      const membership = await this.prisma.restaurantUser.findFirst({
        where: {
          userId: user.id,
          isActive: true,
        },
        include: {
          restaurant: {
            select: { id: true, status: true },
          },
        },
      });

      if (!membership || membership.restaurant.status === 'SUSPENDED') {
        throw new UnauthorizedException(
          'Restaurant membership inactive or suspended',
        );
      }

      restaurantId = membership.restaurantId;
      branchId = membership.branchId;
    }

    const authz = await this.rbacService.getUserAuthorizationContext(
      user.id,
      restaurantId,
    );

    const authenticatedUser: AuthenticatedUser = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      scope: user.scope,
      roles: authz.roles,
      permissions: authz.permissions,
      restaurantId,
      branchId,
      sessionId: session.id,
    };

    (request as Request & { user: AuthenticatedUser }).user = authenticatedUser;
    return true;
  }

  private extractToken(request: Request): string | null {
    const portal = resolvePortalFromRequest(request);
    if (portal) {
      const portalToken = request.cookies?.[PORTAL_COOKIES[portal].access];
      if (typeof portalToken === 'string' && portalToken.length > 0) {
        return portalToken;
      }
    }

    const cookieToken = request.cookies?.[ACCESS_TOKEN_COOKIE];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }

    for (const pair of Object.values(PORTAL_COOKIES)) {
      const t = request.cookies?.[pair.access];
      if (typeof t === 'string' && t.length > 0) {
        return t;
      }
    }

    const authHeader = request.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }

    return null;
  }
}
