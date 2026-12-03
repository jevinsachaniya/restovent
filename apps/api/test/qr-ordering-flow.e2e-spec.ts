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

describe('QR Table Sessions, Customer Cart & Order Placement (e2e)', () => {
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
  let restaurantBId: string;
  let managerAEmail: string;
  let managerBEmail: string;

  let itemAId: string;
  let variantLargeId: string;
  let addonCheeseId: string;
  let addonBId: string;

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

    restaurantASlug = `w5-rest-a-${runId}`;
    const restA = await prisma.restaurant.create({
      data: {
        name: `W5 Rest A ${runId}`,
        slug: restaurantASlug,
        email: `w5-a-${runId}@test.local`,
        phone: '9888800051',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Main A',
        code: `MA5-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    managerAEmail = `mgr-a-w5-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'W5 Manager A',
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

    // Menu for Restaurant A
    const catA = await prisma.menuCategory.create({
      data: { restaurantId: restaurantAId, name: 'Pizzas', isActive: true },
    });
    const itemA = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantAId,
        categoryId: catA.id,
        name: 'Bhavnagar Masala Pizza',
        basePrice: 199,
        isActive: true,
        isAvailable: true,
      },
    });
    itemAId = itemA.id;

    const vLarge = await prisma.itemVariant.create({
      data: {
        menuItemId: itemAId,
        name: 'Large',
        price: 299,
        isActive: true,
      },
    });
    variantLargeId = vLarge.id;

    const grp = await prisma.itemAddonGroup.create({
      data: {
        restaurantId: restaurantAId,
        menuItemId: itemAId,
        name: 'Cheese',
        isRequired: true,
        minSelections: 1,
        maxSelections: 1,
      },
    });
    const cheese = await prisma.itemAddon.create({
      data: {
        menuItemId: itemAId,
        groupId: grp.id,
        name: 'Extra Mozzarella',
        price: 50,
        isActive: true,
      },
    });
    addonCheeseId = cheese.id;

    // Restaurant B + Manager B + Item B Addon
    const restB = await prisma.restaurant.create({
      data: {
        name: `W5 Rest B ${runId}`,
        slug: `w5-rest-b-${runId}`,
        email: `w5-b-${runId}@test.local`,
        phone: '9888800052',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    managerBEmail = `mgr-b-w5-${runId}@test.local`;
    const mgrB = await prisma.user.create({
      data: {
        email: managerBEmail,
        passwordHash,
        fullName: 'W5 Manager B',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrB.id);
    await prisma.restaurantUser.create({
      data: { restaurantId: restaurantBId, userId: mgrB.id, isActive: true },
    });
    await prisma.userRole.create({
      data: {
        userId: mgrB.id,
        roleId: managerRole.id,
        restaurantId: restaurantBId,
      },
    });

    const catB = await prisma.menuCategory.create({
      data: { restaurantId: restaurantBId, name: 'B Cat', isActive: true },
    });
    const itemB = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantBId,
        categoryId: catB.id,
        name: 'B Item',
        basePrice: 100,
      },
    });
    const addonB = await prisma.itemAddon.create({
      data: { menuItemId: itemB.id, name: 'B Addon', price: 20 },
    });
    addonBId = addonB.id;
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

  it('1-17. Complete QR table session, cart/price validation, order placement, idempotency, and manager approval flow', async () => {
    const agentA = request.agent(app.getHttpServer());
    await agentA
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    const agentB = request.agent(app.getHttpServer());
    await agentB
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerBEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    // 1 & 2. Manager creates a table and receives QR token + DataURL
    const tableRes = await agentA
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({
        branchId: branchA1Id,
        tableNumber: `T1-${runId}`,
        name: 'Corner',
        capacity: 4,
      })
      .expect(201);

    const tableId = tableRes.body.table.id as string;
    const initialQrToken = tableRes.body.qrToken as string;
    expect(tableRes.body.qrCodeDataUrl).toContain('data:image/png;base64,');

    // 5. Invalid QR rejected
    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: 'invalid-qr-token-123456' })
      .expect(401);

    // 3. Valid QR creates customer session with HttpOnly cookie
    const custAgent = request.agent(app.getHttpServer());
    const resolveRes1 = await custAgent
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: initialQrToken })
      .expect(200);

    const sessionId1 = resolveRes1.body.session.sessionId as string;
    expect(resolveRes1.body.resumed).toBe(false);

    // 4. Rescan resumes the same active session (no duplicate active sessions)
    const resolveRes2 = await custAgent
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: initialQrToken })
      .expect(200);

    expect(resolveRes2.body.resumed).toBe(true);
    expect(resolveRes2.body.session.sessionId).toBe(sessionId1);

    const activeCount = await prisma.tableSession.count({
      where: { tableId, status: TableSessionStatus.ACTIVE },
    });
    expect(activeCount).toBe(1);

    // 8. Customer views branch menu
    const menuRes = await custAgent
      .get(`/api/public/restaurants/${restaurantASlug}/menu?branchId=${branchA1Id}`)
      .expect(200);
    expect(menuRes.body.categories[0].items[0].id).toBe(itemAId);

    // 10. Backend rejects client price tampering / restaurantId injection
    await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `tamper-${runId}-1`,
        subtotal: 1,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(400);

    // 11. Backend validates required add-on group and rejects cross-restaurant add-on
    await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `missing-addon-${runId}`,
        items: [{ menuItemId: itemAId, variantId: variantLargeId, quantity: 1 }],
      })
      .expect(400);

    await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `cross-addon-${runId}`,
        items: [
          {
            menuItemId: itemAId,
            variantId: variantLargeId,
            addonIds: [addonBId],
            quantity: 1,
          },
        ],
      })
      .expect(400);

    // 12 & 14. Customer places valid order + idempotency prevents duplicate
    const idemKey1 = `order-1-${runId}`;
    const orderPayload = {
      idempotencyKey: idemKey1,
      items: [
        {
          menuItemId: itemAId,
          variantId: variantLargeId,
          addonIds: [addonCheeseId],
          quantity: 2,
        },
      ],
    };

    const orderRes1 = await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send(orderPayload)
      .expect(201);

    const order1Id = orderRes1.body.id as string;
    // (299 + 50) * 2 = 698.00
    expect(Number(orderRes1.body.subtotal)).toBe(698);
    expect(orderRes1.body.tableSessionId).toBe(sessionId1);

    const retryRes = await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send(orderPayload)
      .expect(201);
    expect(retryRes.body.id).toBe(order1Id);

    // 13. Second separate order shares the same table session
    const orderRes2 = await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `order-2-${runId}`,
        items: [
          {
            menuItemId: itemAId,
            addonIds: [addonCheeseId],
            quantity: 1,
          },
        ],
      })
      .expect(201);
    const order2Id = orderRes2.body.id as string;
    expect(orderRes2.body.tableSessionId).toBe(sessionId1);
    expect(Number(orderRes2.body.subtotal)).toBe(249); // 199 + 50

    // 16. Unauthorized Manager B cannot accept Restaurant A's order
    await agentB
      .post(`/api/manager/orders/${order1Id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(404);

    // 15 & 17. Manager A accepts order 1 and rejects order 2; customer sees status updates
    const acceptRes = await agentA
      .post(`/api/manager/orders/${order1Id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(acceptRes.body.status).toBe('ACCEPTED');

    // Duplicate accept rejected
    await agentA
      .post(`/api/manager/orders/${order1Id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(409);

    const rejectRes = await agentA
      .post(`/api/manager/orders/${order2Id}/reject`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Out of dough' })
      .expect(200);
    expect(rejectRes.body.status).toBe('REJECTED');

    const custOrder1 = await custAgent
      .get(`/api/public/orders/${order1Id}`)
      .expect(200);
    expect(custOrder1.body.status).toBe('ACCEPTED');

    // 6. Regenerating QR revokes old QR token
    await agentA
      .post(`/api/manager/tables/${tableId}/qr/regenerate`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: initialQrToken })
      .expect(401);

    // 7. Closed session cannot place new orders
    await agentA
      .post(`/api/manager/tables/${tableId}/session/close`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    await custAgent
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `after-close-${runId}`,
        items: [{ menuItemId: itemAId, addonIds: [addonCheeseId], quantity: 1 }],
      })
      .expect(401);
  });
});
