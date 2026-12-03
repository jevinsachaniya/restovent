import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserScope } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  TENANT_SCOPE_KEY,
  TenantScopeOptions,
} from '../decorators/tenant-scope.decorator.js';
import { AuthenticatedUser } from '../types/auth.types.js';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scopeOptions = this.reflector.getAllAndOverride<TenantScopeOptions>(
      TENANT_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!scopeOptions) {
      return true;
    }

    const request = context.switchToHttp().getRequest<
      Request & {
        user?: AuthenticatedUser;
        tenantContext?: { restaurantId: string; branchId: string | null };
      }
    >();

    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authentication required for tenant access');
    }

    const requestedRestaurantId = this.pickString(
      request.params?.restaurantId,
      request.query?.restaurantId,
      (request.body as Record<string, unknown> | undefined)?.restaurantId,
    );

    const requestedBranchId = this.pickString(
      request.params?.branchId,
      request.query?.branchId,
      (request.body as Record<string, unknown> | undefined)?.branchId,
    );

    if (user.scope === UserScope.PLATFORM_ADMIN) {
      if (!requestedRestaurantId) {
        throw new ForbiddenException(
          'Explicit restaurantId and support grant required',
        );
      }

      const activeGrant = await this.prisma.supportAccessGrant.findFirst({
        where: {
          restaurantId: requestedRestaurantId,
          adminUserId: user.userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      });

      if (!activeGrant) {
        throw new ForbiddenException(
          'Super Admin requires an active SupportAccessGrant for tenant data',
        );
      }

      if (activeGrant.isReadOnly && request.method !== 'GET') {
        throw new ForbiddenException(
          'Support access grant is read-only for this tenant',
        );
      }

      request.tenantContext = {
        restaurantId: requestedRestaurantId,
        branchId: requestedBranchId ?? null,
      };
      return true;
    }

    if (!user.restaurantId) {
      throw new ForbiddenException('User has no assigned restaurant');
    }

    if (requestedRestaurantId && requestedRestaurantId !== user.restaurantId) {
      throw new ForbiddenException('Cross-restaurant access denied');
    }

    if (requestedBranchId) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: requestedBranchId },
        select: { id: true, restaurantId: true, isActive: true },
      });

      if (!branch || branch.restaurantId !== user.restaurantId) {
        throw new ForbiddenException('Cross-restaurant branch access denied');
      }

      if (user.branchId && user.branchId !== requestedBranchId) {
        throw new ForbiddenException('Branch-level access denied');
      }
    }

    const resolvedBranchId = requestedBranchId ?? user.branchId ?? null;
    if (scopeOptions.requireBranch && !resolvedBranchId) {
      throw new ForbiddenException('Branch assignment required');
    }

    request.tenantContext = {
      restaurantId: user.restaurantId,
      branchId: resolvedBranchId,
    };
    return true;
  }

  private pickString(...values: unknown[]): string | null {
    for (const val of values) {
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }
    return null;
  }
}
