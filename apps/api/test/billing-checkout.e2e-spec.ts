import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  PaymentMethod,
  PaymentStatus,
  RestaurantStatus,
  TableSessionStatus,
  TaxType,
  UserScope,
} from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';
import { RbacService } from '../src/modules/rbac/rbac.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Billing, Taxes, Restaurant Checkout & Table Session Closure (e2e)', () => {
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
  let kitchenAEmail: string;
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

    restaurantASlug = `w7-rest-a-${runId}`;
    const restA = await prisma.restaurant.create({
      data: {
        name: `W7 Rest A ${runId}`,
        slug: restaurantASlug,
        email: `w7-a-${runId}@test.local`,
        phone: '9888800071',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Main A',
        code: `A17-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    managerAEmail = `mgr-a-w7-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'W7 Manager A',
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

    kitchenAEmail = `kit-a-w7-${runId}@test.local`;
    const kitA = await prisma.user.create({
      data: {
        email: kitchenAEmail,
        passwordHash,
        fullName: 'W7 Kitchen A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(kitA.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        userId: kitA.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: kitA.id,
        roleId: kitchenRole.id,
        restaurantId: restaurantAId,
      },
    });

    const catA = await prisma.menuCategory.create({
      data: { restaurantId: restaurantAId, name: 'Main', isActive: true },
    });
    const itemA = await prisma.menuItem.create({
      data: {
        restaurantId: restaurantAId,
        categoryId: catA.id,
        name: 'Special Thali',
        basePrice: 200,
        isActive: true,
        isAvailable: true,
      },
    });
    itemAId = itemA.id;

    const restB = await prisma.restaurant.create({
      data: {
        name: `W7 Rest B ${runId}`,
        slug: `w7-rest-b-${runId}`,
        email: `w7-b-${runId}@test.local`,
        phone: '9888800072',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    managerBEmail = `mgr-b-w7-${runId}@test.local`;
    const mgrB = await prisma.user.create({
      data: {
        email: managerBEmail,
        passwordHash,
        fullName: 'W7 Manager B',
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
    await prisma.billPayment.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
    });
    await prisma.bill.deleteMany({
      where: { restaurantId: { in: createdRestaurantIds } },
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

  it('1-20. Exclusive/inclusive taxes, service charge, discount limits, consolidated bill, partial/full payments, closure, new scan & reports', async () => {
    const mgrA = request.agent(app.getHttpServer());
    await mgrA
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    const mgrB = request.agent(app.getHttpServer());
    await mgrB
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerBEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    const kitA = request.agent(app.getHttpServer());
    await kitA
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: kitchenAEmail, password: testPassword, portal: 'kitchen' })
      .expect(200);

    // Configure discount limit (max 20%) and Taxes: 5% GST exclusive + 10% Service Charge
    await mgrA
      .patch('/api/manager/billing/settings')
      .set('X-CSRF-Protection', '1')
      .send({ discountAllowed: true, maxDiscountPercent: 20 })
      .expect(200);

    const gstRes = await mgrA
      .post('/api/manager/billing/tax-configs')
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'GST',
        type: TaxType.PERCENTAGE,
        rate: 5,
        isInclusive: false,
        isServiceFee: false,
      })
      .expect(201);
    const gstId = gstRes.body.id as string;

    await mgrA
      .post('/api/manager/billing/tax-configs')
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'Service Charge',
        type: TaxType.PERCENTAGE,
        rate: 10,
        isServiceFee: true,
      })
      .expect(201);

    // Create Table 1 and Table 2
    const t1Res = await mgrA
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchA1Id, tableNumber: `T1-${runId}` })
      .expect(201);
    const qr1 = t1Res.body.qrToken as string;

    const t2Res = await mgrA
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchA1Id, tableNumber: `T2-${runId}` })
      .expect(201);
    const qr2 = t2Res.body.qrToken as string;

    // Customer 1 (Table 1) places TWO orders (200 + 200 = 400 subtotal)
    const cust1 = request.agent(app.getHttpServer());
    const ses1Res = await cust1
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qr1 })
      .expect(200);
    const session1Id = ses1Res.body.session.sessionId as string;

    const o1 = await cust1
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-o1-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);
    const o2 = await cust1
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-o2-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    // Customer 2 (Table 2) places an order (must NEVER mix into Table 1 bill)
    const cust2 = request.agent(app.getHttpServer());
    const ses2Res = await cust2
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qr2 })
      .expect(200);
    const session2Id = ses2Res.body.session.sessionId as string;

    const o3 = await cust2
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-o3-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    // Accept all 3 orders
    await mgrA
      .post(`/api/manager/orders/${o1.body.id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    await mgrA
      .post(`/api/manager/orders/${o2.body.id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    await mgrA
      .post(`/api/manager/orders/${o3.body.id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    // 7. Discount exceeding maxDiscountPercent (25% > 20%) rejected
    await mgrA
      .post(`/api/manager/billing/sessions/${session1Id}/generate-bill`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `bad-disc-${runId}`,
        discountType: 'PERCENTAGE',
        discountValue: 25,
      })
      .expect(400);

    // 1, 2, 4, 5, 6. Generate consolidated bill with 10% discount on 400.00 -> afterDiscount = 360.00
    // GST 5% excl = 18.00, Service Charge 10% = 36.00 -> grandTotal = 414.00
    const billRes = await mgrA
      .post(`/api/manager/billing/sessions/${session1Id}/generate-bill`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `bill-1-${runId}`,
        discountType: 'PERCENTAGE',
        discountValue: 10,
        discountReason: 'Loyalty',
      })
      .expect(201);

    const billId = billRes.body.id as string;
    expect(billRes.body.items).toHaveLength(2);
    expect(Number(billRes.body.subtotal)).toBe(400);
    expect(Number(billRes.body.discountAmount)).toBe(40);
    expect(Number(billRes.body.taxTotal)).toBe(18);
    expect(Number(billRes.body.serviceCharge)).toBe(36);
    expect(Number(billRes.body.grandTotal)).toBe(414);

    // 9. Duplicate bill generation with different key rejected
    await mgrA
      .post(`/api/manager/billing/sessions/${session1Id}/generate-bill`)
      .set('X-CSRF-Protection', '1')
      .send({ idempotencyKey: `bill-dup-${runId}` })
      .expect(409);

    // 3. Cross-restaurant bill access blocked
    await mgrB.get(`/api/manager/billing/bills/${billId}`).expect(404);

    // 14. Kitchen Staff cannot record payments
    await kitA
      .post(`/api/manager/billing/bills/${billId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `kit-pay-${runId}`,
        amount: 100,
        method: PaymentMethod.CASH,
      })
      .expect(403);

    // 10, 11, 12. Multiple partial payments (200 CASH + 214 UPI = 414)
    const pay1 = await mgrA
      .post(`/api/manager/billing/bills/${billId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `pay-1-${runId}`,
        amount: 200,
        method: PaymentMethod.CASH,
      })
      .expect(201);
    expect(pay1.body.paymentStatus).toBe(PaymentStatus.PARTIALLY_PAID);

    // 15. Session closure blocked with outstanding balance
    await mgrA
      .post(`/api/manager/billing/sessions/${session1Id}/close`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(400);

    // 13. Overpayment rejected (250 > 214 remaining)
    await mgrA
      .post(`/api/manager/billing/bills/${billId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `pay-over-${runId}`,
        amount: 250,
        method: PaymentMethod.CARD,
      })
      .expect(400);

    // Second payment settles bill (214 UPI)
    const pay2 = await mgrA
      .post(`/api/manager/billing/bills/${billId}/payments`)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `pay-2-${runId}`,
        amount: 214,
        method: PaymentMethod.UPI,
        referenceNote: 'UPI-REF-001',
      })
      .expect(201);
    expect(pay2.body.paymentStatus).toBe(PaymentStatus.PAID);

    // 16. Close settled session
    const closeRes = await mgrA
      .post(`/api/manager/billing/sessions/${session1Id}/close`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);
    expect(closeRes.body.status).toBe(TableSessionStatus.CLOSED);

    // Customer 1 can still view their bill, but CANNOT place new orders
    const custBillRes = await cust1.get('/api/public/bill').expect(200);
    expect(custBillRes.body.bill.billNumber).toBe(billRes.body.billNumber);

    await cust1
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-after-close-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(401);

    // 18. New QR scan creates a brand new session
    const newScanRes = await request(app.getHttpServer())
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: qr1 })
      .expect(200);
    expect(newScanRes.body.session.sessionId).not.toBe(session1Id);

    // 5 & 8. Tax-inclusive calculation on Session 2 + historical Bill 1 remains unchanged
    await mgrA
      .patch(`/api/manager/billing/tax-configs/${gstId}`)
      .set('X-CSRF-Protection', '1')
      .send({ isInclusive: true, rate: 5 })
      .expect(200);

    // Verify Bill 1 was NOT mutated when tax config changed
    const bill1After = await mgrA
      .get(`/api/manager/billing/bills/${billId}`)
      .expect(200);
    expect(Number(bill1After.body.grandTotal)).toBe(414);

    // Generate Bill 2 (subtotal 200, 5% inclusive GST = 9.52, 10% service charge = 20.00 -> grandTotal = 220.00)
    const bill2Res = await mgrA
      .post(`/api/manager/billing/sessions/${session2Id}/generate-bill`)
      .set('X-CSRF-Protection', '1')
      .send({ idempotencyKey: `bill-2-${runId}` })
      .expect(201);
    expect(Number(bill2Res.body.taxTotal)).toBe(9.52);
    expect(Number(bill2Res.body.serviceCharge)).toBe(20);
    expect(Number(bill2Res.body.grandTotal)).toBe(220);

    // 20. Reports aggregate sales & payments accurately
    const reportRes = await mgrA.get('/api/manager/reports/summary').expect(200);
    expect(reportRes.body.totals.totalBills).toBe(2);
    expect(Number(reportRes.body.totals.totalSales)).toBe(634); // 414 + 220
    expect(Number(reportRes.body.totals.paidAmount)).toBe(414);
    expect(Number(reportRes.body.totals.outstandingAmount)).toBe(220);
  });

  it('21 & 22. Customer self-generates bill, subsequent accepted order auto-updates bill, and Manager + Kitchen cookies do not collide', async () => {
    // Same agent logs into Manager AND Kitchen simultaneously
    const sharedBrowserAgent = request.agent(app.getHttpServer());
    await sharedBrowserAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerAEmail, password: testPassword, portal: 'manager' })
      .expect(200);

    await sharedBrowserAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: kitchenAEmail, password: testPassword, portal: 'kitchen' })
      .expect(200);

    // Manager endpoint AND Kitchen endpoint both succeed in same cookie jar!
    await sharedBrowserAgent.get('/api/manager/restaurant').expect(200);
    await sharedBrowserAgent.get('/api/kitchen/queue').expect(200);

    // Create Table 3 and let customer place Order 1, Manager accepts, Customer generates bill
    const t3Res = await sharedBrowserAgent
      .post('/api/manager/tables')
      .set('X-CSRF-Protection', '1')
      .send({ branchId: branchA1Id, tableNumber: `T3-${runId}` })
      .expect(201);

    const cust3 = request.agent(app.getHttpServer());
    await cust3
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug: restaurantASlug, token: t3Res.body.qrToken })
      .expect(200);

    const ord1 = await cust3
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-self-1-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    await sharedBrowserAgent
      .post(`/api/manager/orders/${ord1.body.id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    const selfBill1 = await cust3
      .post('/api/public/bill/generate')
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(201);
    expect(Number(selfBill1.body.bill.subtotal)).toBe(200);

    // Customer orders another item after generating bill -> Manager accepts -> bill auto-updates!
    const ord2 = await cust3
      .post('/api/public/orders')
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `w7-self-2-${runId}`,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    await sharedBrowserAgent
      .post(`/api/manager/orders/${ord2.body.id}/accept`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    const selfBill2 = await cust3.get('/api/public/bill').expect(200);
    expect(Number(selfBill2.body.bill.subtotal)).toBe(400);
    expect(selfBill2.body.bill.items).toHaveLength(2);
  });
});
