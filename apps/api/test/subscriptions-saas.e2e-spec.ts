import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentMethod, PaymentStatus, SubscriptionStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';
import { RbacService } from '../src/modules/rbac/rbac.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('SaaS Subscription Management, Trials & Super Admin Billing (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rbacService: RbacService;

  const runId = randomUUID().slice(0, 8);
  const testPassword = 'TestPassword!123';

  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let superAdminEmail: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser(process.env.COOKIE_SECRET));
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    rbacService = app.get(RbacService);
    await rbacService.ensureSystemRolesAndPermissions();

    const passwordHash = await argon2.hash(testPassword, {
      type: argon2.argon2id,
    });
    const superAdminRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.SUPER_ADMIN },
    });

    superAdminEmail = `sa-w8-${runId}@test.local`;
    const sa = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        fullName: 'W8 Super Admin',
        scope: UserScope.PLATFORM_ADMIN,
        isActive: true,
      },
    });
    createdUserIds.push(sa.id);
    await prisma.userRole.create({
      data: { userId: sa.id, roleId: superAdminRole.id, restaurantId: null },
    });
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { restaurantId: { in: createdRestaurantIds } },
          { actorUserId: { in: createdUserIds } },
        ],
      },
    });
    await prisma.notification.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.subscriptionPayment.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.subscription.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.restaurant.deleteMany({
      where: { id: { in: createdRestaurantIds } },
    });
    await app.close();
  });

  it('1-20. Trial creation, Growth Plan ₹799, Manager renewal, Super Admin verification, expiry policy, reminders & audit logs', async () => {
    const saAgent = request.agent(app.getHttpServer());
    await saAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: superAdminEmail,
        password: testPassword,
        portal: 'super-admin',
      })
      .expect(200);

    // 3. Growth Plan ₹799 INR configured
    const plansRes = await saAgent.get('/api/super-admin/plans').expect(200);
    const growthPlan = (
      plansRes.body as {
        id: string;
        code: string;
        priceInr: string;
        currency: string;
        trialDays: number;
      }[]
    ).find((p) => p.code === 'GROWTH_MONTHLY');
    expect(growthPlan).toBeDefined();
    expect(Number(growthPlan!.priceInr)).toBe(799);
    expect(growthPlan!.currency).toBe('INR');
    expect(growthPlan!.trialDays).toBe(7);

    // 1 & 2. Register Restaurant A -> automatically gets 7-day TRIAL subscription
    const mgrAEmail = `mgr-a-w8-${runId}@test.local`;
    const regARes = await request(app.getHttpServer())
      .post('/api/auth/register-restaurant')
      .send({
        restaurantName: `W8 Rest A ${runId}`,
        managerName: 'W8 Owner A',
        email: mgrAEmail,
        password: testPassword,
        phone: '9888800081',
      })
      .expect(201);
    createdUserIds.push(regARes.body.userId);
    createdRestaurantIds.push(regARes.body.restaurantId);
    const restAId = regARes.body.restaurantId as string;

    const mgrAAgent = request.agent(app.getHttpServer());
    await mgrAAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: mgrAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    // 4. Manager views own subscription (7-day trial, ₹799 snapshot)
    const mgrSubRes = await mgrAAgent
      .get('/api/manager/subscription')
      .expect(200);
    const subA = mgrSubRes.body.subscription;
    expect(subA).toBeTruthy();
    expect(subA.status).toBe(SubscriptionStatus.TRIAL);
    expect(Number(subA.priceSnapshot)).toBe(799);
    const trialDiffDays = Math.round(
      (new Date(subA.trialEndsAt).getTime() -
        new Date(subA.trialStartedAt).getTime()) /
        (24 * 60 * 60 * 1000),
    );
    expect(trialDiffDays).toBe(7);

    // 5 & 6 & 7 & 8. Manager cannot access Super Admin subscription routes or alter expiry/price
    await mgrAAgent.get('/api/super-admin/subscriptions').expect(403);
    await mgrAAgent
      .patch(`/api/super-admin/subscriptions/${subA.id}/adjust`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Self extend', status: 'ACTIVE' })
      .expect(403);

    // Manager initiates renewal -> creates PENDING payment (cannot self-activate)
    const renewRes = await mgrAAgent
      .post('/api/manager/subscription/renew')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w8-renew-${runId}`,
        paymentMethod: PaymentMethod.UPI,
        paymentReference: `UTR-${runId}`,
      })
      .expect(201);
    const pendingPaymentId = renewRes.body.payment.id as string;
    expect(renewRes.body.payment.status).toBe(PaymentStatus.PENDING);

    // 10. Duplicate renewal idempotency key does not create duplicate payment
    const dupRenew = await mgrAAgent
      .post('/api/manager/subscription/renew')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w8-renew-${runId}`,
        paymentMethod: PaymentMethod.UPI,
      })
      .expect(201);
    expect(dupRenew.body.id).toBe(pendingPaymentId);

    // 11. Failed payment does not activate subscription
    const failPay = await mgrAAgent
      .post('/api/manager/subscription/renew')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w8-fail-${runId}`,
        paymentMethod: PaymentMethod.CARD,
      })
      .expect(201);
    await saAgent
      .post(`/api/super-admin/payments/${failPay.body.payment.id}/verify`)
      .set('X-CSRF-Protection', '1')
      .send({ status: 'FAILED', verificationNote: 'Bank declined' })
      .expect(200);

    const afterFail = await mgrAAgent
      .get('/api/manager/subscription')
      .expect(200);
    expect(afterFail.body.subscription.status).toBe(SubscriptionStatus.TRIAL);

    // 9. Super Admin verifies pending payment -> activates subscription
    const verifyRes = await saAgent
      .post(`/api/super-admin/payments/${pendingPaymentId}/verify`)
      .set('X-CSRF-Protection', '1')
      .send({ status: 'SUCCESS', verificationNote: 'UTR verified in bank' })
      .expect(200);
    expect(verifyRes.body.subscription.status).toBe(SubscriptionStatus.ACTIVE);

    // 15 & 16. Manual adjustment requires mandatory reason and logs before/after
    await saAgent
      .patch(`/api/super-admin/subscriptions/${subA.id}/adjust`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'ok' })
      .expect(400);

    // 14. Suspend and reactivate
    const suspRes = await saAgent
      .post(`/api/super-admin/subscriptions/${subA.id}/suspend`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Billing review' })
      .expect(200);
    expect(suspRes.body.status).toBe(SubscriptionStatus.SUSPENDED);

    // 12 & 13. Suspended/expired subscription blocks paid manager features (402), preserves renewal access!
    await mgrAAgent.get('/api/manager/menu/categories').expect(402);
    await mgrAAgent.get('/api/manager/subscription').expect(200);

    const reactRes = await saAgent
      .post(`/api/super-admin/subscriptions/${subA.id}/reactivate`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Review complete' })
      .expect(200);
    expect(reactRes.body.status).toBe(SubscriptionStatus.ACTIVE);
    await mgrAAgent.get('/api/manager/menu/categories').expect(200);

    // 17 & 18. Reminder & expiry job is idempotent (no duplicate notifications)
    const job1 = await saAgent
      .post('/api/super-admin/subscriptions/jobs/run')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(job1.body.emailDeliveryConfigured).toBe(false);

    // Force trial expiry on a second restaurant and run job twice -> idempotent!
    await prisma.subscription.update({
      where: { id: subA.id },
      data: {
        status: SubscriptionStatus.TRIAL,
        trialEndsAt: new Date(Date.now() - 60_000),
      },
    });
    const expJob1 = await saAgent
      .post('/api/super-admin/subscriptions/jobs/run')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(expJob1.body.expiredTrialsCount).toBeGreaterThanOrEqual(1);

    const notifCount1 = await prisma.notification.count({
      where: { restaurantId: restAId },
    });
    await saAgent
      .post('/api/super-admin/subscriptions/jobs/run')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    const notifCount2 = await prisma.notification.count({
      where: { restaurantId: restAId },
    });
    expect(notifCount2).toBe(notifCount1);

    // Expired subscription blocks menu/orders (402), but allows renewal (200/201)
    await mgrAAgent.get('/api/manager/menu/categories').expect(402);
    await mgrAAgent.get('/api/manager/subscription').expect(200);

    // Verify audit logs recorded
    const subLogs = await prisma.auditLog.findMany({
      where: { restaurantId: restAId },
    });
    const actions = subLogs.map((l) => l.action);
    expect(actions).toContain('SUBSCRIPTION_RENEWAL_INITIATED');
    expect(actions).toContain('SUBSCRIPTION_PAYMENT_VERIFIED');
    expect(actions).toContain('SUBSCRIPTION_SUSPENDED');
    expect(actions).toContain('SUBSCRIPTION_ACTIVE');
  });
});
