import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import {
  PaymentMethod,
  PaymentStatus,
  Prisma,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import {
  AdjustSubscriptionDto,
  CreatePlanDto,
  CreateSubscriptionDto,
  InitiateRenewalDto,
  ListSubscriptionPaymentsQueryDto,
  ListSubscriptionsQueryDto,
  RecordManualSubscriptionPaymentDto,
  UpdatePlanDto,
  VerifySubscriptionPaymentDto,
} from './dto/subscriptions.dto.js';

const GROWTH_PLAN_CODE = 'GROWTH_MONTHLY';
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SubscriptionsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.DATABASE_URL) {
      await this.ensureDefaultPlans();
    }
  }

  async ensureDefaultPlans(): Promise<void> {
    await this.prisma.subscriptionPlan.createMany({
      data: [
        {
          code: GROWTH_PLAN_CODE,
          name: 'Growth Plan',
          priceInr: new Prisma.Decimal('799.00'),
          currency: 'INR',
          billingDays: 30,
          trialDays: 7,
          features: {
            qrOrdering: true,
            kitchenDisplay: true,
            billingAndReports: true,
            multiBranchSupport: true,
          },
          isActive: true,
        },
      ],
      skipDuplicates: true,
    });
  }

  // ==========================================
  // PLANS (SUPER ADMIN)
  // ==========================================

  async listPlans() {
    return this.prisma.subscriptionPlan.findMany({
      orderBy: { priceInr: 'asc' },
    });
  }

  async createPlan(
    dto: CreatePlanDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Plan code "${code}" already exists`);
    }

    const plan = await this.prisma.subscriptionPlan.create({
      data: {
        code,
        name: dto.name.trim(),
        priceInr: new Prisma.Decimal(dto.priceInr.toFixed(2)),
        currency: (dto.currency ?? 'INR').toUpperCase(),
        billingDays: dto.billingDays ?? 30,
        trialDays: dto.trialDays ?? 7,
        features: dto.features
          ? (dto.features as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        isActive: true,
      },
    });

    await this.auditLog.log({
      actorUserId,
      action: 'SUBSCRIPTION_PLAN_CREATED',
      entityType: 'SubscriptionPlan',
      entityId: plan.id,
      afterState: {
        code: plan.code,
        name: plan.name,
        priceInr: plan.priceInr.toString(),
        currency: plan.currency,
      },
      ipAddress,
    });

    return plan;
  }

  async updatePlan(
    planId: string,
    dto: UpdatePlanDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { id: planId },
    });
    if (!existing) {
      throw new NotFoundException('Subscription plan not found');
    }

    const updated = await this.prisma.subscriptionPlan.update({
      where: { id: planId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.priceInr !== undefined
          ? { priceInr: new Prisma.Decimal(dto.priceInr.toFixed(2)) }
          : {}),
        ...(dto.currency !== undefined
          ? { currency: dto.currency.trim().toUpperCase() }
          : {}),
        ...(dto.billingDays !== undefined
          ? { billingDays: dto.billingDays }
          : {}),
        ...(dto.trialDays !== undefined ? { trialDays: dto.trialDays } : {}),
        ...(dto.features !== undefined
          ? { features: dto.features as Prisma.InputJsonValue }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditLog.log({
      actorUserId,
      action: 'SUBSCRIPTION_PLAN_UPDATED',
      entityType: 'SubscriptionPlan',
      entityId: planId,
      beforeState: {
        name: existing.name,
        priceInr: existing.priceInr.toString(),
        trialDays: existing.trialDays,
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        priceInr: updated.priceInr.toString(),
        trialDays: updated.trialDays,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  // ==========================================
  // TRIAL & SUBSCRIPTION LIFECYCLE
  // ==========================================

  async createTrialForRestaurant(
    restaurantId: string,
    planCode = GROWTH_PLAN_CODE,
    actorUserId?: string,
  ) {
    await this.ensureDefaultPlans();

    const plan = await this.prisma.subscriptionPlan.findUnique({
      where: { code: planCode },
    });
    if (!plan || !plan.isActive) {
      throw new NotFoundException(`Active plan "${planCode}" not found`);
    }

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + plan.trialDays * DAY_MS);

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT id FROM restaurants WHERE id = ? FOR UPDATE',
        restaurantId,
      );

      const existing = await tx.subscription.findFirst({
        where: {
          restaurantId,
          status: { in: [SubscriptionStatus.TRIAL, SubscriptionStatus.ACTIVE] },
        },
      });
      if (existing) {
        throw new ConflictException(
          'Restaurant already has an active or trial subscription',
        );
      }

      return tx.subscription.create({
        data: {
          restaurantId,
          planId: plan.id,
          planNameSnapshot: plan.name,
          priceSnapshot: plan.priceInr,
          currencySnapshot: plan.currency,
          status: SubscriptionStatus.TRIAL,
          startDate: now,
          trialStartedAt: now,
          trialEndsAt,
          currentPeriodEnd: trialEndsAt,
          nextRenewalDate: trialEndsAt,
          autoRenew: false,
        },
        include: { plan: true },
      });
    });

    if (actorUserId) {
      await this.auditLog.log({
        restaurantId,
        actorUserId,
        action: 'SUBSCRIPTION_TRIAL_CREATED',
        entityType: 'Subscription',
        entityId: created.id,
        afterState: {
          planCode: plan.code,
          priceSnapshot: created.priceSnapshot.toString(),
          trialEndsAt: created.trialEndsAt?.toISOString(),
        },
      });
    }

    return created;
  }

  async listSubscriptions(query: ListSubscriptionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.SubscriptionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            restaurant: {
              OR: [
                { name: { contains: search } },
                { slug: { contains: search } },
                { email: { contains: search } },
              ],
            },
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.subscription.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          restaurant: {
            select: { id: true, name: true, slug: true, email: true, status: true },
          },
          plan: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.subscription.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getSubscriptionById(id: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      include: {
        restaurant: {
          select: { id: true, name: true, slug: true, email: true, phone: true, status: true },
        },
        plan: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }

    const auditLogs = await this.prisma.auditLog.findMany({
      where: { entityType: 'Subscription', entityId: id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });

    return { ...sub, auditLogs };
  }

  async createByAdmin(
    dto: CreateSubscriptionDto,
    actorUserId: string,
  ) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: dto.restaurantId },
      select: { id: true },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return this.createTrialForRestaurant(
      dto.restaurantId,
      dto.planCode ?? GROWTH_PLAN_CODE,
      actorUserId,
    );
  }

  async adjustSubscription(
    id: string,
    dto: AdjustSubscriptionDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.subscription.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Subscription not found');
    }

    let planPatch: {
      planId?: string;
      planNameSnapshot?: string;
      priceSnapshot?: Prisma.Decimal;
      currencySnapshot?: string;
    } = {};

    if (dto.planId) {
      const plan = await this.prisma.subscriptionPlan.findUnique({
        where: { id: dto.planId },
      });
      if (!plan) {
        throw new NotFoundException('Target plan not found');
      }
      planPatch = {
        planId: plan.id,
        planNameSnapshot: plan.name,
        priceSnapshot: plan.priceInr,
        currencySnapshot: plan.currency,
      };
    }

    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        ...planPatch,
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.trialEndsAt !== undefined
          ? { trialEndsAt: new Date(dto.trialEndsAt) }
          : {}),
        ...(dto.currentPeriodEnd !== undefined
          ? {
              currentPeriodEnd: new Date(dto.currentPeriodEnd),
              nextRenewalDate: new Date(dto.currentPeriodEnd),
            }
          : {}),
      },
      include: { plan: true },
    });

    await this.auditLog.log({
      restaurantId: existing.restaurantId,
      actorUserId,
      action: 'SUBSCRIPTION_MANUAL_ADJUSTMENT',
      entityType: 'Subscription',
      entityId: id,
      reason: dto.reason.trim(),
      beforeState: {
        status: existing.status,
        planId: existing.planId,
        trialEndsAt: existing.trialEndsAt?.toISOString() ?? null,
        currentPeriodEnd: existing.currentPeriodEnd.toISOString(),
      },
      afterState: {
        status: updated.status,
        planId: updated.planId,
        trialEndsAt: updated.trialEndsAt?.toISOString() ?? null,
        currentPeriodEnd: updated.currentPeriodEnd.toISOString(),
      },
      ipAddress,
    });

    return updated;
  }

  async changeStatusByAdmin(
    id: string,
    nextStatus: 'SUSPENDED' | 'ACTIVE' | 'CANCELLED',
    reason: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.subscription.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Subscription not found');
    }

    const now = new Date();
    const updated = await this.prisma.subscription.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === 'SUSPENDED' ? { suspendedAt: now } : {}),
        ...(nextStatus === 'CANCELLED' ? { cancelledAt: now } : {}),
        ...(nextStatus === 'ACTIVE' ? { suspendedAt: null } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId: existing.restaurantId,
      actorUserId,
      action: `SUBSCRIPTION_${nextStatus}`,
      entityType: 'Subscription',
      entityId: id,
      reason: reason.trim(),
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  // ==========================================
  // SUBSCRIPTION PAYMENTS (SEPARATE FROM FOOD BILLS)
  // ==========================================

  async listPayments(query: ListSubscriptionPaymentsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.SubscriptionPaymentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { paymentReference: { contains: search } },
              {
                subscription: {
                  restaurant: { name: { contains: search } },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.subscriptionPayment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          subscription: {
            select: {
              id: true,
              status: true,
              restaurant: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      }),
      this.prisma.subscriptionPayment.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async recordManualPaymentByAdmin(
    subscriptionId: string,
    dto: RecordManualSubscriptionPaymentDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const now = new Date();
    const amountDec = new Prisma.Decimal(dto.amountInr.toFixed(2));

    const result = await this.prisma.$transaction(async (tx) => {
      const dupKey = await tx.subscriptionPayment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (dupKey) {
        if (dupKey.subscriptionId === subscriptionId) {
          const sub = await tx.subscription.findUniqueOrThrow({
            where: { id: subscriptionId },
            include: { payments: true },
          });
          return { subscription: sub, payment: dupKey };
        }
        throw new ConflictException('Payment idempotency key already used');
      }

      await tx.$executeRawUnsafe(
        'SELECT id FROM subscriptions WHERE id = ? FOR UPDATE',
        subscriptionId,
      );

      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true },
      });
      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      const payment = await tx.subscriptionPayment.create({
        data: {
          subscriptionId,
          restaurantId: sub.restaurantId,
          planNameSnapshot: sub.planNameSnapshot,
          amountInr: amountDec,
          currency: sub.currencySnapshot,
          paymentMethod: dto.paymentMethod as PaymentMethod,
          status: PaymentStatus.SUCCESS,
          paymentReference: dto.paymentReference?.trim() ?? null,
          idempotencyKey: dto.idempotencyKey,
          verifiedByAdminId: actorUserId,
          verifiedAt: now,
          verificationNote: dto.verificationNote.trim(),
          paidAt: now,
        },
      });

      const basePeriodStart =
        sub.status === SubscriptionStatus.ACTIVE && sub.currentPeriodEnd > now
          ? sub.currentPeriodEnd
          : now;
      const nextPeriodEnd = new Date(
        basePeriodStart.getTime() + sub.plan.billingDays * DAY_MS,
      );

      const updatedSub = await tx.subscription.update({
        where: { id: subscriptionId },
        data: {
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: nextPeriodEnd,
          nextRenewalDate: nextPeriodEnd,
          suspendedAt: null,
        },
        include: { payments: { orderBy: { createdAt: 'desc' } } },
      });

      return { subscription: updatedSub, payment };
    });

    await this.auditLog.log({
      restaurantId: result.subscription.restaurantId,
      actorUserId,
      action: 'SUBSCRIPTION_MANUAL_PAYMENT_VERIFIED',
      entityType: 'SubscriptionPayment',
      entityId: result.payment.id,
      reason: dto.verificationNote.trim(),
      afterState: {
        subscriptionId,
        amountInr: amountDec.toString(),
        status: PaymentStatus.SUCCESS,
        nextPeriodEnd: result.subscription.currentPeriodEnd.toISOString(),
      },
      ipAddress,
    });

    return result;
  }

  async verifyPaymentByAdmin(
    paymentId: string,
    dto: VerifySubscriptionPaymentDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT id FROM subscription_payments WHERE id = ? FOR UPDATE',
        paymentId,
      );

      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: paymentId },
        include: { subscription: { include: { plan: true } } },
      });
      if (!payment) {
        throw new NotFoundException('Subscription payment not found');
      }
      if (payment.status !== PaymentStatus.PENDING) {
        throw new ConflictException(
          `Payment is already finalized with status ${payment.status}`,
        );
      }

      const updatedPayment = await tx.subscriptionPayment.update({
        where: { id: paymentId },
        data: {
          status: dto.status as PaymentStatus,
          verifiedByAdminId: actorUserId,
          verifiedAt: now,
          verificationNote: dto.verificationNote.trim(),
          paidAt: dto.status === 'SUCCESS' ? now : null,
        },
      });

      let updatedSub = payment.subscription;
      if (dto.status === 'SUCCESS') {
        const sub = payment.subscription;
        const basePeriodStart =
          sub.status === SubscriptionStatus.ACTIVE && sub.currentPeriodEnd > now
            ? sub.currentPeriodEnd
            : now;
        const nextPeriodEnd = new Date(
          basePeriodStart.getTime() + sub.plan.billingDays * DAY_MS,
        );

        updatedSub = await tx.subscription.update({
          where: { id: sub.id },
          data: {
            status: SubscriptionStatus.ACTIVE,
            currentPeriodEnd: nextPeriodEnd,
            nextRenewalDate: nextPeriodEnd,
            suspendedAt: null,
          },
          include: { plan: true },
        });
      }

      return { payment: updatedPayment, subscription: updatedSub };
    });

    await this.auditLog.log({
      restaurantId: result.subscription.restaurantId,
      actorUserId,
      action:
        dto.status === 'SUCCESS'
          ? 'SUBSCRIPTION_PAYMENT_VERIFIED'
          : 'SUBSCRIPTION_PAYMENT_FAILED',
      entityType: 'SubscriptionPayment',
      entityId: paymentId,
      reason: dto.verificationNote.trim(),
      beforeState: { status: PaymentStatus.PENDING },
      afterState: { status: dto.status },
      ipAddress,
    });

    return result;
  }

  // ==========================================
  // MANAGER SUBSCRIPTION PORTAL
  // ==========================================

  async getManagerSubscription(restaurantId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      include: {
        plan: {
          select: {
            id: true,
            code: true,
            name: true,
            priceInr: true,
            currency: true,
            billingDays: true,
            trialDays: true,
            features: true,
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            planNameSnapshot: true,
            amountInr: true,
            currency: true,
            paymentMethod: true,
            status: true,
            paymentReference: true,
            paidAt: true,
            createdAt: true,
          },
        },
      },
    });

    const notifications = await this.prisma.notification.findMany({
      where: {
        restaurantId,
        type: { startsWith: 'SUBSCRIPTION_' },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return { subscription, notifications };
  }

  async initiateRenewalByManager(
    restaurantId: string,
    dto: InitiateRenewalDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existingKey = await this.prisma.subscriptionPayment.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existingKey) {
      if (existingKey.restaurantId === restaurantId) {
        return existingKey;
      }
      throw new ConflictException('Idempotency key already used');
    }

    const subscription = await this.prisma.subscription.findFirst({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });

    if (!subscription) {
      throw new NotFoundException('No subscription found for this restaurant');
    }

    // Always use server-side plan price, NEVER client-supplied amount/status
    const payment = await this.prisma.subscriptionPayment.create({
      data: {
        subscriptionId: subscription.id,
        restaurantId,
        planNameSnapshot: subscription.plan.name,
        amountInr: subscription.plan.priceInr,
        currency: subscription.plan.currency,
        paymentMethod: dto.paymentMethod as PaymentMethod,
        status: PaymentStatus.PENDING,
        paymentReference: dto.paymentReference?.trim() ?? null,
        idempotencyKey: dto.idempotencyKey,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'SUBSCRIPTION_RENEWAL_INITIATED',
      entityType: 'SubscriptionPayment',
      entityId: payment.id,
      afterState: {
        subscriptionId: subscription.id,
        amountInr: payment.amountInr.toString(),
        status: PaymentStatus.PENDING,
        paymentMethod: payment.paymentMethod,
      },
      ipAddress,
    });

    return {
      payment,
      verificationRequired: true,
      message:
        'Renewal request recorded as PENDING. Subscription activates after verified payment confirmation.',
    };
  }

  // ==========================================
  // BACKGROUND EXPIRY & REMINDER JOB (IDEMPOTENT)
  // ==========================================

  async processLifecycleAndReminders(now = new Date()) {
    const expiredTrials = await this.prisma.subscription.updateMany({
      where: {
        status: SubscriptionStatus.TRIAL,
        trialEndsAt: { lte: now },
      },
      data: { status: SubscriptionStatus.EXPIRED },
    });

    const expiredActive = await this.prisma.subscription.updateMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: { lte: now },
      },
      data: { status: SubscriptionStatus.EXPIRED },
    });

    const candidates = await this.prisma.subscription.findMany({
      where: {
        status: {
          in: [
            SubscriptionStatus.TRIAL,
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.EXPIRED,
          ],
        },
      },
      include: {
        restaurant: { select: { id: true, name: true } },
      },
    });

    let remindersCreated = 0;

    for (const sub of candidates) {
      const targetEnd =
        sub.status === SubscriptionStatus.TRIAL && sub.trialEndsAt
          ? sub.trialEndsAt
          : sub.currentPeriodEnd;

      const diffDays = Math.ceil(
        (targetEnd.getTime() - now.getTime()) / DAY_MS,
      );
      const periodKey = targetEnd.toISOString().slice(0, 10);

      let milestone: '7_DAYS' | '3_DAYS' | 'EXPIRED' | null = null;
      if (sub.status === SubscriptionStatus.EXPIRED || diffDays <= 0) {
        milestone = 'EXPIRED';
      } else if (diffDays <= 3) {
        milestone = '3_DAYS';
      } else if (diffDays <= 7) {
        milestone = '7_DAYS';
      }

      if (!milestone) continue;

      const idempotencyKey = `sub-reminder:${sub.id}:${milestone}:${periodKey}`;
      const title =
        milestone === 'EXPIRED'
          ? 'Subscription Expired'
          : milestone === '3_DAYS'
            ? 'Subscription Expiring in 3 Days'
            : 'Subscription Expiring in 7 Days';
      const body =
        milestone === 'EXPIRED'
          ? `${sub.restaurant.name} subscription (${sub.planNameSnapshot}) has expired. Renew to restore full access.`
          : `${sub.restaurant.name} subscription (${sub.planNameSnapshot}) expires on ${periodKey}.`;

      const res = await this.prisma.notification.createMany({
        data: [
          {
            restaurantId: sub.restaurantId,
            type: `SUBSCRIPTION_REMINDER_${milestone}`,
            title,
            body,
            idempotencyKey,
          },
        ],
        skipDuplicates: true,
      });

      remindersCreated += res.count;
    }

    return {
      expiredTrialsCount: expiredTrials.count,
      expiredActiveCount: expiredActive.count,
      remindersCreated,
      emailDeliveryConfigured: false,
    };
  }
}
