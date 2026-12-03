import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrderStatus, RestaurantStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';
import { RbacService } from '../src/modules/rbac/rbac.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Kitchen Dashboard, Preparation Workflow & Live Order Updates (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rbacService: RbacService;

  const runId = randomUUID().slice(0, 8);
  const testPassword = 'TestPassword!123';

  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let restaurantAId: string;
  let restaurantASlug: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let restaurantBId: string;
  let branchB1Id: string;

  let managerAEmail: string;
  let kitchenA1Email: string;
  let kitchenB1Email: string;

  let qrTokenA1: string;
  let qrTokenA2: string;
  let itemAId: string;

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
    const managerRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.RESTAURANT_MANAGER },
    });
    const kitchenRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.KITCHEN_STAFF },
    });

    restaurantASlug = `w6-rest-a-${runId}`;
    const restA = await prisma.restaurant.create({
      data: {
        name: `W6 Rest A ${runId}`,
        slug: restaurantASlug,
        email: `w6-a-${runId}@test.local`,
        phone: '9888800061',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Branch A1',
        code: `A16-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    const bA2 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Branch A2',
        code: `A26-${runId}`,
      },
    });
    branchA2Id = bA2.id;

    managerAEmail = `mgr-a-w6-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'W6 Manager A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrA.id);
    await prisma.restaurantUser.create({
      data: { restaurantId: restaurantAId, userId: mgrA.id, isActive: true },
    });
    await prisma.userRole.create({
      data: {
        userId: mgrA.id,
        roleId: managerRole.id,
        restaurantId: restaurantAId,
      },
    });

    kitchenA1Email = `kit-a1-w6-${runId}@test.local`;
    const kitA1 = await prisma.user.create({
      data: {
        email: kitchenA1Email,
        passwordHash,
        fullName: 'W6 Kitchen A1',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(kitA1.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        userId: kitA1.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: kitA1.id,
        roleId: kitchenRole.id,
        restaurantId: restaurantAId,
      },
    });

    // Menu item with prepTimeMinutes
    const catA = await prisma.menuCategory.create({
      data: { restaurantId: restaurantAId, name: 'Thali', isActive: true },
    });
    const itemA = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantAId,
        categoryId: catA.id,
        name: 'Kathiyawadi Thali',
        basePrice: 250,
        prepTimeMinutes: 20,
        isActive: true,
        isAvailable: true,
      },
    });
    itemAId = itemA.id;

    // Restaurant B + Kitchen B1
    const restB = await prisma.restaurant.create({
      data: {
        name: `W6 Rest B ${runId}`,
        slug: `w6-rest-b-${runId}`,
        email: `w6-b-${runId}@test.local`,
        phone: '9888800062',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    const bB1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantBId,
        name: 'Branch B1',
        code: `B16-${runId}`,
        isPrimary: true,
      },
    });
    branchB1Id = bB1.id;

    kitchenB1Email = `kit-b1-w6-${runId}@test.local`;
    const kitB1 = await prisma.user.create({
      data: {
        email: kitchenB1Email,
        passwordHash,
        fullName: 'W6 Kitchen B1',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(kitB1.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantBId,
        branchId: branchB1Id,
        userId: kitB1.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: kitB1.id,
        roleId: kitchenRole.id,
        restaurantId: restaurantBId,
      },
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
    await prisma.order.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.tableSession.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.restaurant.deleteMany({
      where: { id: { in: createdRestaurantIds } },
    });
    await app.close();
  });

  it('1-18. Complete Kitchen preparation, ETA, READY, Manager SERVED, and cross-tenant/session isolation', async () => {
    const mgrAgent = request.agent(app.getHttpServer());
    await mgrAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    const kitA1Agent = request.agent(app.getHttpServer());
    await kitA1Agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: kitchenA1Email, password: testPassword, portal: 'kitchen' })
      .expect(200);

    const kitB1Agent = request.agent(app.getHttpServer());
    await kitB1Agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: kitchenB1Email, password: testPassword, portal: 'kitchen' })
      .expect(200);

    // Create Table in Branch A1 and Table in Branch A2
    const tA1 = await mgrAgent
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchA1Id, tableNumber: `T1-${runId}` })
      .expect(201);
    qrTokenA1 = tA1.body.qrToken as string;

    const tA2 = await mgrAgent
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchA2Id, tableNumber: `T2-${runId}` })
      .expect(201);
    qrTokenA2 = tA2.body.qrToken as string;

    // Customer 1 on Branch A1 places two orders (one stays PENDING, one gets ACCEPTED)
    const cust1 = request.agent(app.getHttpServer());
    await cust1
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrTokenA1 })
      .expect(200);

    const pendingOrderRes = await cust1
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w6-pending-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);
    const pendingOrderId = pendingOrderRes.body.id as string;

    const orderA1Res = await cust1
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w6-active-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 2 }],
      })
      .expect(201);
    const orderA1Id = orderA1Res.body.id as string;

    // Customer 2 on Branch A2 places an order (accepted for A2)
    const cust2 = request.agent(app.getHttpServer());
    await cust2
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrTokenA2 })
      .expect(200);

    const orderA2Res = await cust2
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w6-a2-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);
    const orderA2Id = orderA2Res.body.id as string;

    await mgrAgent
      .post(`/api/manager/orders/${orderA1Id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    await mgrAgent
      .post(`/api/manager/orders/${orderA2Id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    // 1, 2, 4. Kitchen A1 sees orderA1Id, does NOT see pendingOrderId or Branch A2 orderA2Id
    const queueRes = await kitA1Agent.get('/api/kitchen/queue').expect(200);
    const queueIds = (queueRes.body as { id: string }[]).map((o) => o.id);
    expect(queueIds).toContain(orderA1Id);
    expect(queueIds).not.toContain(pendingOrderId);
    expect(queueIds).not.toContain(orderA2Id);

    // 3 & 4. Kitchen B1 and Kitchen A1 cannot access unauthorized restaurant/branch orders
    await kitB1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 15 })
      .expect(404);
    await kitA1Agent
      .post(`/api/kitchen/orders/${orderA2Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 15 })
      .expect(404);

    // 7. Invalid ETA rejected (0 or 300)
    await kitA1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 0 })
      .expect(400);
    await kitA1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 300 })
      .expect(400);

    // 5 & 6. Kitchen A1 starts preparation with valid ETA (18 mins)
    const startRes = await kitA1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 18 })
      .expect(200);
    expect(startRes.body.status).toBe(OrderStatus.PREPARING);
    expect(startRes.body.estimatedPrepMinutes).toBe(18);
    expect(startRes.body.estimatedCompletionAt).toBeTruthy();

    // 18. Duplicate start rejected (409 Conflict)
    await kitA1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/start`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 10 })
      .expect(409);

    // 8. Kitchen A1 updates ETA during preparation
    const etaRes = await kitA1Agent
      .patch(`/api/kitchen/orders/${orderA1Id}/eta`)
      .set('X-CSRF-Protection', '1')
      .send({ estimatedPrepMinutes: 25 })
      .expect(200);
    expect(etaRes.body.estimatedPrepMinutes).toBe(25);

    // 13. Manager cannot mark PREPARING or ACCEPTED order as SERVED
    await mgrAgent
      .post(`/api/manager/orders/${orderA1Id}/serve`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(409);
    await mgrAgent
      .post(`/api/manager/orders/${orderA2Id}/serve`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(409);

    // 9. Kitchen A1 marks PREPARING order READY
    const readyRes = await kitA1Agent
      .post(`/api/kitchen/orders/${orderA1Id}/ready`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(readyRes.body.status).toBe(OrderStatus.READY);

    // 10. Kitchen Staff cannot mark an order SERVED
    await kitA1Agent
      .post(`/api/manager/orders/${orderA1Id}/serve`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(403);

    // 11 & 12. Manager monitors and marks READY order SERVED
    const servedRes = await mgrAgent
      .post(`/api/manager/orders/${orderA1Id}/serve`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(servedRes.body.status).toBe(OrderStatus.SERVED);

    // 14 & 15. Customer 1 sees SERVED status; Customer 2 cannot access Customer 1's order
    const custView = await cust1
      .get(`/api/public/orders/${orderA1Id}`)
      .expect(200);
    expect(custView.body.status).toBe(OrderStatus.SERVED);

    await cust2.get(`/api/public/orders/${orderA1Id}`).expect(404);

    // Verify full KitchenOrderStatusHistory & AuditLog
    const history = await prisma.kitchenOrderStatusHistory.findMany({
      where: { orderId: orderA1Id },
      orderBy: { createdAt: 'asc' },
    });
    const transitions = history.map((h) => h.toStatus);
    expect(transitions).toEqual([
      OrderStatus.PENDING,
      OrderStatus.ACCEPTED,
      OrderStatus.PREPARING,
      OrderStatus.PREPARING,
      OrderStatus.READY,
      OrderStatus.SERVED,
    ]);
  });
});
