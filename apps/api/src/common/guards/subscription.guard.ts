import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SubscriptionStatus, UserScope } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ALLOW_EXPIRED_SUBSCRIPTION_KEY } from '../decorators/allow-expired-subscription.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { AuthenticatedUser } from '../types/auth.types.js';

@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const allowExpired = this.reflector.getAllAndOverride<boolean>(
      ALLOW_EXPIRED_SUBSCRIPTION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowExpired) return true;

    const request = context.switchToHttp().getRequest();
    const path = (request.path || request.originalUrl || '') as string;
    if (path.startsWith('/api/auth') || path.startsWith('/auth')) {
      return true;
    }

    const user = request.user as AuthenticatedUser | undefined;
    if (!user || user.scope === UserScope.PLATFORM_ADMIN || !user.restaurantId) {
      return true;
    }

    const latestSub = await this.prisma.subscription.findFirst({
      where: { restaurantId: user.restaurantId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        trialEndsAt: true,
        currentPeriodEnd: true,
      },
    });

    // Restaurants without a subscription record are not blocked (legacy fixtures)
    if (!latestSub) {
      return true;
    }

    const now = new Date();
    const isBlockedStatus =
      latestSub.status === SubscriptionStatus.EXPIRED ||
      latestSub.status === SubscriptionStatus.SUSPENDED ||
      latestSub.status === SubscriptionStatus.CANCELLED ||
      latestSub.status === SubscriptionStatus.PAST_DUE;

    const isTrialPastDue =
      latestSub.status === SubscriptionStatus.TRIAL &&
      latestSub.trialEndsAt !== null &&
      latestSub.trialEndsAt <= now;

    const isPeriodPastDue =
      latestSub.status === SubscriptionStatus.ACTIVE &&
      latestSub.currentPeriodEnd <= now;

    if (isBlockedStatus || isTrialPastDue || isPeriodPastDue) {
      throw new HttpException(
        'Restaurant subscription is expired or inactive. Please renew in Subscription settings.',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    return true;
  }
}
