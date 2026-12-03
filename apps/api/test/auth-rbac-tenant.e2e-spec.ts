import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RestaurantStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { RoleName } from '../src/modules/rbac/rbac.constants.js';
import { RbacService } from '../src/modules/rbac/rbac.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Authentication, RBAC & Tenant Isolation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rbacService: RbacService;

  const runId = randomUUID().slice(0, 8);
  const testPassword = 'TestPassword!123';

  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let restaurantAId: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let restaurantBId: string;
  let branchB1Id: string;

  let managerAEmail: string;
  let kitchenA1Email: string;
  let inactiveUserEmail: string;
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

    // Create isolated test Restaurants A & B and Branches
    const restA = await prisma.restaurant.create({
      data: {
        name: `Test Rest A ${runId}`,
        slug: `test-rest-a-${runId}`,
        email: `rest-a-${runId}@test.local`,
        phone: '9999900001',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Branch A1',
        code: `A1-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    const bA2 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Branch A2',
        code: `A2-${runId}`,
      },
    });
    branchA2Id = bA2.id;

    const restB = await prisma.restaurant.create({
      data: {
        name: `Test Rest B ${runId}`,
        slug: `test-rest-b-${runId}`,
        email: `rest-b-${runId}@test.local`,
        phone: '9999900002',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    const bB1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantBId,
        name: 'Branch B1',
        code: `B1-${runId}`,
        isPrimary: true,
      },
    });
    branchB1Id = bB1.id;

    const managerRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.RESTAURANT_MANAGER },
    });
    const kitchenRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.KITCHEN_STAFF },
    });
    const superAdminRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.SUPER_ADMIN },
    });

    // Manager A
    managerAEmail = `manager-a-${runId}@test.local`;
    const managerA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'Manager A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(managerA.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: null,
        userId: managerA.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: managerA.id,
        roleId: managerRole.id,
        restaurantId: restaurantAId,
      },
    });

    // Kitchen Staff A1 (assigned strictly to branchA1Id)
    kitchenA1Email = `kitchen-a1-${runId}@test.local`;
    const kitchenA1 = await prisma.user.create({
      data: {
        email: kitchenA1Email,
        passwordHash,
        fullName: 'Kitchen A1',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(kitchenA1.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        userId: kitchenA1.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: kitchenA1.id,
        roleId: kitchenRole.id,
        restaurantId: restaurantAId,
      },
    });

    // Inactive user
    inactiveUserEmail = `inactive-${runId}@test.local`;
    const inactiveUser = await prisma.user.create({
      data: {
        email: inactiveUserEmail,
        passwordHash,
        fullName: 'Inactive User',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: false,
      },
    });
    createdUserIds.push(inactiveUser.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        userId: inactiveUser.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: inactiveUser.id,
        roleId: managerRole.id,
        restaurantId: restaurantAId,
      },
    });

    // Super Admin
    superAdminEmail = `super-admin-${runId}@test.local`;
    const superAdmin = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        fullName: 'Test Super Admin',
        scope: UserScope.PLATFORM_ADMIN,
        isActive: true,
      },
    });
    createdUserIds.push(superAdmin.id);
    await prisma.userRole.create({
      data: {
        userId: superAdmin.id,
        roleId: superAdminRole.id,
        restaurantId: null,
      },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
    await prisma.restaurant.deleteMany({
      where: { id: { in: createdRestaurantIds } },
    });
    await app.close();
  });

  it('1. Successful login sets HttpOnly cookies and returns user context', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(200);

    expect(res.body.user.email).toBe(managerAEmail);
    expect(res.body.user.roles).toContain(RoleName.RESTAURANT_MANAGER);
    const setCookies = res.headers['set-cookie'] as unknown as string[];
    expect(setCookies.some((c) => c.startsWith('rv_manager_access='))).toBe(true);
    expect(setCookies.some((c) => c.startsWith('rv_manager_refresh='))).toBe(true);
    expect(setCookies.every((c) => c.includes('HttpOnly'))).toBe(true);
  });

  it('2. Incorrect password returns generic 401 error', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: 'WrongPassword!999',
        portal: 'manager',
      })
      .expect(401);

    expect(res.body.message).toBe('Invalid email or password');
  });

  it('3. Inactive user login is rejected with generic 401 error', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: inactiveUserEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(401);

    expect(res.body.message).toBe('Invalid email or password');
  });

  it('4 & 5. Refresh token rotation works and reuse detection revokes family', async () => {
    const agent = request.agent(app.getHttpServer());

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(200);

    const initialCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const initialRefreshCookie = initialCookies.find((c) =>
      c.startsWith('rv_manager_refresh='),
    )!;

    // Rotate once via agent
    const refreshRes = await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Protection', '1')
      .expect(200);
    expect(refreshRes.body.user.email).toBe(managerAEmail);

    // Replay the OLD refresh token -> triggers reuse detection & revokes family
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', initialRefreshCookie)
      .set('X-CSRF-Protection', '1')
      .expect(401);

    // Subsequent refresh with the newer token in the same family must also fail
    await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Protection', '1')
      .expect(401);
  });

  it('6. Logout revokes session and rejects subsequent access', async () => {
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
      })
      .expect(200);

    await agent.get('/api/auth/me').expect(200);

    await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Protection', '1')
      .expect(200);

    await agent.get('/api/auth/me').expect(401);
  });

  it('7. Unauthorized access is rejected on protected endpoints', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/super-admin/overview')
      .expect(401);
  });

  it('8 & 11. Manager permission checks pass for own restaurant and block Restaurant B', async () => {
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
      })
      .expect(200);

    // Own restaurant succeeds
    const ownRes = await agent
      .get(`/api/manager/restaurants/${restaurantAId}/summary`)
      .expect(200);
    expect(ownRes.body.restaurant.id).toBe(restaurantAId);

    // Cross-restaurant access blocked
    await agent
      .get(`/api/manager/restaurants/${restaurantBId}/summary`)
      .expect(403);

    // Super Admin endpoint blocked for Manager
    await agent.get('/api/super-admin/overview').expect(403);
  });

  it('9 & 12. Kitchen Staff permission checks and branch-level isolation', async () => {
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: kitchenA1Email,
        password: testPassword,
        portal: 'kitchen',
      })
      .expect(200);

    // Assigned branch succeeds
    const queueRes = await agent
      .get(`/api/kitchen/branches/${branchA1Id}/queue`)
      .expect(200);
    expect(queueRes.body.branchId).toBe(branchA1Id);

    // Another branch in same restaurant is blocked
    await agent
      .get(`/api/kitchen/branches/${branchA2Id}/queue`)
      .expect(403);

    // Branch in Restaurant B is blocked
    await agent
      .get(`/api/kitchen/branches/${branchB1Id}/queue`)
      .expect(403);

    // Manager & Super Admin endpoints blocked for Kitchen Staff
    await agent
      .get(`/api/manager/restaurants/${restaurantAId}/summary`)
      .expect(403);
    await agent.get('/api/super-admin/overview').expect(403);
  });

  it('10. Super Admin authorization succeeds on platform endpoints', async () => {
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: superAdminEmail,
        password: testPassword,
        portal: 'super-admin',
      })
      .expect(200);

    const res = await agent.get('/api/super-admin/overview').expect(200);
    expect(res.body.portal).toBe('super-admin');
  });

  it('13. Customer public endpoint does not require an internal user account', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/customer/public-check')
      .expect(200);
    expect(res.body.requiresInternalLogin).toBe(false);
  });

  it('14. Super Admin cannot be created through public registration', async () => {
    // Attempt to inject role/scope fields -> rejected by forbidNonWhitelisted
    await request(app.getHttpServer())
      .post('/api/auth/register-restaurant')
      .send({
        restaurantName: `Evil Rest ${runId}`,
        managerName: 'Attacker',
        email: `evil-${runId}@test.local`,
        password: testPassword,
        phone: '9999900099',
        role: 'SUPER_ADMIN',
      })
      .expect(400);

    // Valid registration only assigns RESTAURANT_MANAGER
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register-restaurant')
      .send({
        restaurantName: `Legit Rest ${runId}`,
        managerName: 'Legit Owner',
        email: `legit-${runId}@test.local`,
        password: testPassword,
        phone: '9999900088',
      })
      .expect(201);

    createdUserIds.push(regRes.body.userId);
    createdRestaurantIds.push(regRes.body.restaurantId);
    expect(regRes.body.assignedRole).toBe(RoleName.RESTAURANT_MANAGER);
  });
});
