import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RestaurantStatus, TableSessionStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';
import { RbacService } from '../src/modules/rbac/rbac.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Multi-Party Table Grouping & Independent Dining Sessions (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rbacService: RbacService;

  const runId = randomUUID().slice(0, 8);
  const testPassword = 'TestPassword!123';

  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let restaurantAId: string;
  let restaurantASlug: string;
  let branchAId: string;
  let managerAEmail: string;
  let kitchenAEmail: string;
  let itemPizzaId: string;
  let itemBurgerId: string;

  let restaurantBId: string;
  let restaurantBSlug: string;
  let branchBId: string;
  let managerBEmail: string;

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
    const [managerRole, kitchenRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { name: RoleName.RESTAURANT_MANAGER } }),
      prisma.role.findUniqueOrThrow({ where: { name: RoleName.KITCHEN_STAFF } }),
    ]);

    restaurantASlug = `mpg-a-${runId}`;
    const restA = await prisma.restaurant.create({
      data: {
        name: `MPG Rest A ${runId}`,
        slug: restaurantASlug,
        email: `mpg-a-${runId}@test.local`,
        phone: '9888811101',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Branch A',
        code: `BA-${runId}`,
        isPrimary: true,
      },
    });
    branchAId = bA.id;

    managerAEmail = `mpg-mgr-a-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'MPG Manager A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrA.id);
    await prisma.restaurantUser.create({
      data: { restaurantId: restaurantAId, branchId: branchAId, userId: mgrA.id, isActive: true },
    });
    await prisma.userRole.create({
      data: { userId: mgrA.id, roleId: managerRole.id, restaurantId: restaurantAId },
    });

    kitchenAEmail = `mpg-kit-a-${runId}@test.local`;
    const kitA = await prisma.user.create({
      data: {
        email: kitchenAEmail,
        passwordHash,
        fullName: 'MPG Kitchen A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(kitA.id);
    await prisma.restaurantUser.create({
      data: { restaurantId: restaurantAId, branchId: branchAId, userId: kitA.id, isActive: true },
    });
    await prisma.userRole.create({
      data: { userId: kitA.id, roleId: kitchenRole.id, restaurantId: restaurantAId },
    });

    const catA = await prisma.menuCategory.create({
      data: { restaurantId: restaurantAId, name: 'Mains', isActive: true },
    });
    const pizza = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantAId,
        categoryId: catA.id,
        name: 'Margherita Pizza',
        basePrice: 400,
        isAvailable: true,
        isActive: true,
      },
    });
    itemPizzaId = pizza.id;

    const burger = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantAId,
        categoryId: catA.id,
        name: 'Veggie Burger',
        basePrice: 300,
        isAvailable: true,
        isActive: true,
      },
    });
    itemBurgerId = burger.id;

    // Restaurant B for cross-tenant checks
    restaurantBSlug = `mpg-b-${runId}`;
    const restB = await prisma.restaurant.create({
      data: {
        name: `MPG Rest B ${runId}`,
        slug: restaurantBSlug,
        email: `mpg-b-${runId}@test.local`,
        phone: '9888811102',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    const bB = await prisma.branch.create({
      data: {
        restaurantId: restaurantBId,
        name: 'Branch B',
        code: `BB-${runId}`,
        isPrimary: true,
      },
    });
    branchBId = bB.id;

    managerBEmail = `mpg-mgr-b-${runId}@test.local`;
    const mgrB = await prisma.user.create({
      data: {
        email: managerBEmail,
        passwordHash,
        fullName: 'MPG Manager B',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrB.id);
    await prisma.restaurantUser.create({
      data: { restaurantId: restaurantBId, branchId: branchBId, userId: mgrB.id, isActive: true },
    });
    await prisma.userRole.create({
      data: { userId: mgrB.id, roleId: managerRole.id, restaurantId: restaurantBId },
    });
  }, 30000);

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { restaurantId: { in: createdRestaurantIds } },
          { actorUserId: { in: createdUserIds } },
        ],
      },
    });
    await prisma.billPayment.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.bill.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.order.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.groupInvitation.deleteMany({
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

  it('A-E. Enforces capacity, group isolation, invitations, simultaneous orders, kitchen view, and independent bills/closure', async () => {
    const mgrAgentA = request.agent(app.getHttpServer());
    await mgrAgentA
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    const kitAgentA = request.agent(app.getHttpServer());
    await kitAgentA
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: kitchenAEmail, password: testPassword, portal: 'kitchen' })
      .expect(200);

    const mgrAgentB = request.agent(app.getHttpServer());
    await mgrAgentB
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerBEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    // Create Table T01 (capacity 4) and Table T02 (capacity 4) in Restaurant A, and Table TB1 in Restaurant B
    const t01Res = await mgrAgentA
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchAId, tableNumber: `T01-${runId}`, capacity: 4 })
      .expect(201);
    const table01Id = t01Res.body.table.id as string;
    const qrToken01 = t01Res.body.qrToken as string;

    const t02Res = await mgrAgentA
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchAId, tableNumber: `T02-${runId}`, capacity: 4 })
      .expect(201);
    const qrToken02 = t02Res.body.qrToken as string;

    const tb1Res = await mgrAgentB
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchBId, tableNumber: `TB1-${runId}`, capacity: 4 })
      .expect(201);
    const qrTokenB1 = tb1Res.body.qrToken as string;

    // 1. Inspect QR without cookie -> requiresChoice: true, full capacity available
    const inspect1 = await request(app.getHttpServer())
      .post('/api/public/qr-sessions/inspect')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01 })
      .expect(200);
    expect(inspect1.body.resumed).toBe(false);
    expect(inspect1.body.requiresChoice).toBe(true);
    expect(inspect1.body.table.capacity).toBe(4);
    expect(inspect1.body.table.availableSeats).toBe(4);

    // 2. Group A starts with 2 guests
    const groupAAgent = request.agent(app.getHttpServer());
    const startA = await groupAAgent
      .post('/api/public/qr-sessions/start-group')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01, guestCount: 2 })
      .expect(201);
    const sessionAId = startA.body.session.sessionId as string;
    const inviteCodeA = startA.body.invitationCode as string;
    expect(startA.body.session.groupCode).toBe('Group A');
    expect(startA.body.session.guestCount).toBe(2);
    expect(inviteCodeA).toHaveLength(8);

    // Rescan by Group A device resumes Group A (never creates duplicate or joins stranger)
    const inspectRescanA = await groupAAgent
      .post('/api/public/qr-sessions/inspect')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01 })
      .expect(200);
    expect(inspectRescanA.body.resumed).toBe(true);
    expect(inspectRescanA.body.session.sessionId).toBe(sessionAId);

    // 3. New device inspects T01 -> still requires choice, sees 2 available seats
    const groupBAgent = request.agent(app.getHttpServer());
    const inspect2 = await groupBAgent
      .post('/api/public/qr-sessions/inspect')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01 })
      .expect(200);
    expect(inspect2.body.requiresChoice).toBe(true);
    expect(inspect2.body.table.allocatedSeats).toBe(2);
    expect(inspect2.body.table.availableSeats).toBe(2);

    // 4. Group B tries 3 guests -> rejected (409 Conflict, only 2 seats left)
    await groupBAgent
      .post('/api/public/qr-sessions/start-group')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01, guestCount: 3 })
      .expect(409);

    // 5. Group B starts with 1 guest -> succeeds, 1 seat left
    const startB = await groupBAgent
      .post('/api/public/qr-sessions/start-group')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qrToken01, guestCount: 1 })
      .expect(201);
    const sessionBId = startB.body.session.sessionId as string;
    expect(sessionBId).not.toBe(sessionAId);
    expect(startB.body.session.groupCode).toBe('Group B');

    // 6. Simultaneous group creation race for last 1 seat (two requests each asking 1 seat)
    const [race1, race2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/public/qr-sessions/start-group')
        .set('X-CSRF-Protection', '1')
        .send({ restaurantSlug: restaurantASlug, token: qrToken01, guestCount: 1 }),
      request(app.getHttpServer())
        .post('/api/public/qr-sessions/start-group')
        .set('X-CSRF-Protection', '1')
        .send({ restaurantSlug: restaurantASlug, token: qrToken01, guestCount: 1 }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    expect(raceStatuses).toEqual([201, 409]);

    const raceWinnerSessionId =
      race1.status === 201
        ? (race1.body.session.sessionId as string)
        : (race2.body.session.sessionId as string);

    // Verify allocated seats never exceeded 4
    const tableListAfterRace = await mgrAgentA
      .get('/api/manager/tables')
      .expect(200);
    const t01Row = (tableListAfterRace.body as Array<{ id: string; allocatedSeats: number; availableSeats: number; activeGroupCount: number }>)
      .find((t) => t.id === table01Id)!;
    expect(t01Row.allocatedSeats).toBe(4);
    expect(t01Row.availableSeats).toBe(0);
    expect(t01Row.activeGroupCount).toBe(3);

    // Close the 3rd race-winner group directly via manager to free 1 seat back for invitation tests
    await prisma.tableSession.update({
      where: { id: raceWinnerSessionId },
      data: { status: TableSessionStatus.CLOSED, closedAt: new Date() },
    });

    // 7. Invitation security tests:
    // Invalid invitation rejected
    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantASlug,
        token: qrToken01,
        invitationCode: 'INVALID9',
      })
      .expect(401);

    // Cross-table and cross-restaurant invitation rejected
    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantASlug,
        token: qrToken02,
        invitationCode: inviteCodeA,
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantBSlug,
        token: qrTokenB1,
        invitationCode: inviteCodeA,
      })
      .expect(401);

    // Authorized friend joins Group A using Group A's invitation code (0 additional seats since already counted in Group A's 2)
    const friendAAgent = request.agent(app.getHttpServer());
    const joinA = await friendAAgent
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantASlug,
        token: qrToken01,
        invitationCode: inviteCodeA,
        additionalGuests: 0,
      })
      .expect(200);
    expect(joinA.body.session.sessionId).toBe(sessionAId);
    expect(joinA.body.session.isGroupOwner).toBe(false);

    // Non-owner device cannot create or revoke invitations
    await friendAAgent
      .post('/api/public/qr-sessions/invitations')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(403);

    // Group A owner revokes invitation -> subsequent join fails
    const invListRes = await groupAAgent
      .get('/api/public/qr-sessions/invitations')
      .expect(200);
    const invId = invListRes.body[0].id as string;
    await groupAAgent
      .post(`/api/public/qr-sessions/invitations/${invId}/revoke`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantASlug,
        token: qrToken01,
        invitationCode: inviteCodeA,
      })
      .expect(401);

    // Expired invitation rejected
    const expInvRes = await groupAAgent
      .post('/api/public/qr-sessions/invitations')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(201);
    await prisma.groupInvitation.update({
      where: { id: expInvRes.body.id as string },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/join-group')
      .set('X-CSRF-Protection', '1')
      .send({
        restaurantSlug: restaurantASlug,
        token: qrToken01,
        invitationCode: expInvRes.body.invitationCode as string,
      })
      .expect(401);

    // 8. Group A and Group B place orders simultaneously
    const [orderARes, orderBRes] = await Promise.all([
      groupAAgent
        .post('/api/public/orders')
        .set('X-CSRF-Protection', '1')
        .send({
          idempotencyKey: `ord-a-${runId}`,
          items: [{ menuItemId: itemPizzaId, quantity: 1 }],
        }),
      groupBAgent
        .post('/api/public/orders')
        .set('X-CSRF-Protection', '1')
        .send({
          idempotencyKey: `ord-b-${runId}`,
          items: [{ menuItemId: itemBurgerId, quantity: 1 }],
        }),
    ]);
    expect(orderARes.status).toBe(201);
    expect(orderBRes.status).toBe(201);
    const orderAId = orderARes.body.id as string;
    const orderBId = orderBRes.body.id as string;

    // Group A sees only Group A orders (and joined friend sees Group A orders too); Group A cannot access Group B order
    const listOrdersA = await groupAAgent.get('/api/public/orders').expect(200);
    const listOrdersFriendA = await friendAAgent.get('/api/public/orders').expect(200);
    const listOrdersB = await groupBAgent.get('/api/public/orders').expect(200);
    expect(listOrdersA.body.map((o: { id: string }) => o.id)).toEqual([orderAId]);
    expect(listOrdersFriendA.body.map((o: { id: string }) => o.id)).toEqual([orderAId]);
    expect(listOrdersB.body.map((o: { id: string }) => o.id)).toEqual([orderBId]);

    await groupAAgent.get(`/api/public/orders/${orderBId}`).expect(404);
    await groupBAgent.get(`/api/public/orders/${orderAId}`).expect(404);

    // Manager accepts both orders -> Kitchen sees both with groupCode & without credentials
    await mgrAgentA
      .post(`/api/manager/orders/${orderAId}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    await mgrAgentA
      .post(`/api/manager/orders/${orderBId}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    const kitchenQueue = await kitAgentA.get('/api/kitchen/queue').expect(200);
    const qOrderA = (kitchenQueue.body as Array<{ id: string; tableSession?: { id: string; groupCode: string; sessionToken?: unknown } }>)
      .find((o) => o.id === orderAId)!;
    const qOrderB = (kitchenQueue.body as Array<{ id: string; tableSession?: { id: string; groupCode: string; sessionToken?: unknown } }>)
      .find((o) => o.id === orderBId)!;
    expect(qOrderA.tableSession?.groupCode).toBe('Group A');
    expect(qOrderB.tableSession?.groupCode).toBe('Group B');
    expect(qOrderA.tableSession?.sessionToken).toBeUndefined();

    // 9. Independent Bills & Settlement
    const billARes = await groupAAgent
      .post('/api/public/bill/generate')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(201);
    const billBRes = await groupBAgent
      .post('/api/public/bill/generate')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(201);

    expect(Number(billARes.body.bill.grandTotal)).toBe(400);
    expect(Number(billBRes.body.bill.grandTotal)).toBe(300);
    expect(billARes.body.bill.billNumber).not.toBe(billBRes.body.bill.billNumber);

    // Group A sees only Group A's bill when fetching /api/public/bill
    const getBillA = await groupAAgent.get('/api/public/bill').expect(200);
    expect(getBillA.body.bill.billNumber).toBe(billARes.body.bill.billNumber);
    expect(Number(getBillA.body.bill.grandTotal)).toBe(400);

    // Manager views table sessions -> sees both groups
    const mgrTableSessions = await mgrAgentA
      .get(`/api/manager/tables/${table01Id}/sessions`)
      .expect(200);
    expect(mgrTableSessions.body.table.allocatedSeats).toBe(3);
    expect(mgrTableSessions.body.table.availableSeats).toBe(1);
    expect(mgrTableSessions.body.activeGroups).toHaveLength(2);

    const billAId = mgrTableSessions.body.activeGroups.find(
      (g: { id: string }) => g.id === sessionAId,
    ).bill.id as string;
    const billBId = mgrTableSessions.body.activeGroups.find(
      (g: { id: string }) => g.id === sessionBId,
    ).bill.id as string;

    // Pay Group A bill in full (partial + remainder) and close Group A
    await mgrAgentA
      .post(`/api/manager/billing/bills/${billAId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({ idempotencyKey: `pay-a1-${runId}`, amount: 250, method: 'UPI' })
      .expect(201);
    await mgrAgentA
      .post(`/api/manager/billing/bills/${billAId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({ idempotencyKey: `pay-a2-${runId}`, amount: 150, method: 'CASH' })
      .expect(201);

    await mgrAgentA
      .post(`/api/manager/billing/sessions/${sessionAId}/close`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    // Group A closed -> Group A's 2 seats released, Group B (1 guest) STILL active!
    const afterCloseA = await mgrAgentA
      .get(`/api/manager/tables/${table01Id}/sessions`)
      .expect(200);
    expect(afterCloseA.body.table.allocatedSeats).toBe(1);
    expect(afterCloseA.body.table.availableSeats).toBe(3);
    expect(afterCloseA.body.activeGroups).toHaveLength(1);
    expect(afterCloseA.body.activeGroups[0].id).toBe(sessionBId);

    // Group B pays and closes -> table becomes 100% available
    await mgrAgentA
      .post(`/api/manager/billing/bills/${billBId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({ idempotencyKey: `pay-b1-${runId}`, amount: 300, method: 'CARD' })
      .expect(201);
    await mgrAgentA
      .post(`/api/manager/billing/sessions/${sessionBId}/close`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    const afterCloseAll = await mgrAgentA
      .get(`/api/manager/tables/${table01Id}/sessions`)
      .expect(200);
    expect(afterCloseAll.body.table.allocatedSeats).toBe(0);
    expect(afterCloseAll.body.table.availableSeats).toBe(4);
    expect(afterCloseAll.body.activeGroups).toHaveLength(0);
  }, 30000);
});
