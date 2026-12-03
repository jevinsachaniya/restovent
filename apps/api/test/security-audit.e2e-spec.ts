import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, RestaurantStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';

describe('Security Audit & Production Hardening (E2E)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();

  const suffix = Date.now().toString(36);
  const superAdminEmail = `sec-admin-${suffix}@restovent.test`;
  const managerEmail = `sec-mgr-${suffix}@restovent.test`;
  const password = 'SecurityAuditPassword!123';

  let restaurantId = '';
  let restaurantSlug = '';
  let branchId = '';
  let categoryId = '';
  let menuItemId = '';
  let tableId = '';
  let adminCookie: string[] = [];
  let managerCookie: string[] = [];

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

    const hash = await argon2.hash(password, { type: argon2.argon2id });

    const superAdminRole = await prisma.role.upsert({
      where: { name: RoleName.SUPER_ADMIN },
      update: {},
      create: { name: RoleName.SUPER_ADMIN, isSystem: true },
    });
    const managerRole = await prisma.role.upsert({
      where: { name: RoleName.RESTAURANT_MANAGER },
      update: {},
      create: { name: RoleName.RESTAURANT_MANAGER, isSystem: true },
    });

    const adminUser = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash: hash,
        fullName: 'Security Super Admin',
        scope: UserScope.PLATFORM_ADMIN,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: { userId: adminUser.id, roleId: superAdminRole.id },
    });

    const restaurant = await prisma.restaurant.create({
      data: {
        name: `Sec Audit Cafe ${suffix}`,
        slug: `sec-audit-${suffix}`,
        email: `cafe-${suffix}@restovent.test`,
        phone: '9998887776',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantId = restaurant.id;
    restaurantSlug = restaurant.slug;

    const branch = await prisma.branch.create({
      data: {
        restaurantId,
        name: 'Main Branch',
        code: 'MAIN',
        isPrimary: true,
        isActive: true,
      },
    });
    branchId = branch.id;

    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        passwordHash: hash,
        fullName: 'Security Manager',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    await prisma.restaurantUser.create({
      data: { restaurantId, userId: managerUser.id, isActive: true },
    });
    await prisma.userRole.create({
      data: {
        userId: managerUser.id,
        roleId: managerRole.id,
        restaurantId,
      },
    });

    const cat = await prisma.menuCategory.create({
      data: { restaurantId, name: 'Starters', sortOrder: 1 },
    });
    categoryId = cat.id;

    const item = await prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId,
        name: 'Paneer Tikka',
        basePrice: '200.00',
        isVeg: true,
        isAvailable: true,
      },
    });
    menuItemId = item.id;

    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: superAdminEmail, password, portal: 'super-admin' })
      .expect(200);
    adminCookie = adminLogin.headers['set-cookie'] as unknown as string[];

    const mgrLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({ email: managerEmail, password, portal: 'manager' })
      .expect(200);
    managerCookie = mgrLogin.headers['set-cookie'] as unknown as string[];
  });

  afterAll(async () => {
    if (restaurantId) {
      await prisma.bill.deleteMany({ where: { restaurantId } });
      await prisma.order.deleteMany({ where: { restaurantId } });
      await prisma.tableSession.deleteMany({ where: { restaurantId } });
      await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [superAdminEmail, managerEmail] } },
    });
    await app.close();
    await prisma.$disconnect();
  });

  it('1-6. Health check, unauthenticated denial, CSRF, SupportAccessGrant, persistent QR, and production test-pay gate', async () => {
    // 1. Health endpoint reports DB up
    const healthRes = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(healthRes.body.status).toBe('ok');
    expect(healthRes.body.database).toBe('up');

    // 2. Unauthenticated access rejected
    await request(app.getHttpServer()).get('/api/manager/tables').expect(401);
    await request(app.getHttpServer()).get('/api/kitchen/queue').expect(401);
    await request(app.getHttpServer())
      .get('/api/super-admin/restaurants')
      .expect(401);

    // 3. CSRF blocks invalid Origin and missing X-CSRF-Protection with auth cookie
    await request(app.getHttpServer())
      .post('/api/manager/tables')
      .set('Cookie', managerCookie)
      .set('Origin', 'https://evil.example.com')
      .set('X-CSRF-Protection', '1')
      .send({ branchId, tableNumber: 'T-99' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/manager/tables')
      .set('Cookie', managerCookie)
      .send({ branchId, tableNumber: 'T-99' })
      .expect(403);

    // 4. Super Admin cannot access tenant-scoped manager routes without SupportAccessGrant
    await request(app.getHttpServer())
      .get(`/api/manager/tables?restaurantId=${restaurantId}`)
      .set('Cookie', adminCookie)
      .expect(403);

    // 5. DTO rejects unknown/forbidNonWhitelisted fields
    await request(app.getHttpServer())
      .post('/api/manager/tables')
      .set('Cookie', managerCookie)
      .set('X-CSRF-Protection', '1')
      .send({ branchId, tableNumber: 'T-01', unexpectedField: 'hack' })
      .expect(400);

    // 6. Create table & verify GET /manager/tables/:id/qr returns identical QR URL without revoking
    const createdTable = await request(app.getHttpServer())
      .post('/api/manager/tables')
      .set('Cookie', managerCookie)
      .set('X-CSRF-Protection', '1')
      .send({ branchId, tableNumber: 'T-01', capacity: 4 })
      .expect(201);
    tableId = createdTable.body.table.id;
    const originalUrl: string = createdTable.body.qrScanUrl;

    const viewedQr = await request(app.getHttpServer())
      .get(`/api/manager/tables/${tableId}/qr`)
      .set('Cookie', managerCookie)
      .expect(200);
    expect(viewedQr.body.qrScanUrl).toBe(originalUrl);
    expect(viewedQr.body.qrCodeDataUrl).toContain('data:image/png;base64,');

    const rawToken = new URL(originalUrl).searchParams.get('t')!;
    const resolved = await request(app.getHttpServer())
      .post('/api/public/qr-sessions/resolve')
      .set('X-CSRF-Protection', '1')
      .send({ restaurantSlug, token: rawToken })
      .expect(200);
    const customerCookie = resolved.headers['set-cookie'] as unknown as string[];

    // 7. Customer places order, Manager accepts, Customer generates bill & tests pay-test + production gate
    const orderRes = await request(app.getHttpServer())
      .post('/api/public/orders')
      .set('Cookie', customerCookie)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `sec-ord-${suffix}`,
        items: [{ menuItemId, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/manager/orders/${orderRes.body.id}/accept`)
      .set('Cookie', managerCookie)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/public/bill/generate')
      .set('Cookie', customerCookie)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(201);

    // Production gate blocks pay-test when NODE_ENV=production and ENABLE_TEMP_TEST_PAYMENT !== 'true'
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await request(app.getHttpServer())
        .post('/api/public/bill/pay-test')
        .set('Cookie', customerCookie)
        .set('X-CSRF-Protection', '1')
        .send({
          idempotencyKey: `sec-pay-prod-${suffix}`,
          method: 'UPI',
        })
        .expect(403);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }

    // In test/dev mode, pay-test succeeds and prevents duplicate overpayment
    const paidRes = await request(app.getHttpServer())
      .post('/api/public/bill/pay-test')
      .set('Cookie', customerCookie)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `sec-pay-${suffix}`,
        method: 'NET_BANKING',
      })
      .expect(201);
    expect(paidRes.body.bill.paymentStatus).toBe('PAID');

    await request(app.getHttpServer())
      .post('/api/public/bill/pay-test')
      .set('Cookie', customerCookie)
      .set('X-CSRF-Protection', '1')
      .send({
        idempotencyKey: `sec-pay-dup-${suffix}`,
        method: 'UPI',
      })
      .expect(400);
  });
});
