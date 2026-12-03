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

describe('Restaurant, Branch & Staff Management (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rbacService: RbacService;

  const runId = randomUUID().slice(0, 8);
  const testPassword = 'TestPassword!123';

  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let superAdminEmail: string;
  let managerAEmail: string;
  let restaurantAId: string;
  let branchA1Id: string;
  let restaurantBId: string;
  let branchB1Id: string;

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
    const managerRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.RESTAURANT_MANAGER },
    });

    superAdminEmail = `sa-w3-${runId}@test.local`;
    const sa = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        fullName: 'W3 Super Admin',
        scope: UserScope.PLATFORM_ADMIN,
        isActive: true,
      },
    });
    createdUserIds.push(sa.id);
    await prisma.userRole.create({
      data: { userId: sa.id, roleId: superAdminRole.id, restaurantId: null },
    });

    const restA = await prisma.restaurant.create({
      data: {
        name: `W3 Rest A ${runId}`,
        slug: `w3-rest-a-${runId}`,
        email: `w3-a-${runId}@test.local`,
        phone: '9888800001',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Main A',
        code: `MA-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    managerAEmail = `mgr-a-w3-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'W3 Manager A',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrA.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantAId,
        branchId: null,
        userId: mgrA.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: mgrA.id,
        roleId: managerRole.id,
        restaurantId: restaurantAId,
      },
    });

    const restB = await prisma.restaurant.create({
      data: {
        name: `W3 Rest B ${runId}`,
        slug: `w3-rest-b-${runId}`,
        email: `w3-b-${runId}@test.local`,
        phone: '9888800002',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    const bB1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantBId,
        name: 'Main B',
        code: `MB-${runId}`,
        isPrimary: true,
      },
    });
    branchB1Id = bB1.id;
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
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.restaurant.deleteMany({
      where: { id: { in: createdRestaurantIds } },
    });
    await app.close();
  });

  it('1 & 2 & 12. Super Admin can create, suspend (with reason), and reactivate a restaurant with audit logs', async () => {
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

    const createRes = await saAgent
      .post('/api/super-admin/restaurants')
      .set('X-CSRF-Protection', '1')
      .send({
        name: `Created By SA ${runId}`,
        email: `sa-created-${runId}@test.local`,
        phone: '9777700001',
        city: 'Bhavnagar',
        state: 'Gujarat',
      })
      .expect(201);

    const createdId = createRes.body.id as string;
    createdRestaurantIds.push(createdId);
    expect(createRes.body.status).toBe('ACTIVE');

    // Suspend without reason -> 400
    await saAgent
      .post(`/api/super-admin/restaurants/${createdId}/suspend`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'no' })
      .expect(400);

    // Suspend with valid reason
    const suspendRes = await saAgent
      .post(`/api/super-admin/restaurants/${createdId}/suspend`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Compliance verification pending' })
      .expect(200);
    expect(suspendRes.body.status).toBe('SUSPENDED');

    // Reactivate
    const reactivateRes = await saAgent
      .post(`/api/super-admin/restaurants/${createdId}/reactivate`)
      .set('X-CSRF-Protection', '1')
      .send({ reason: 'Compliance verified' })
      .expect(200);
    expect(reactivateRes.body.status).toBe('ACTIVE');

    // Verify audit logs recorded
    const logs = await prisma.auditLog.findMany({
      where: { restaurantId: createdId },
      orderBy: { createdAt: 'asc' },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain('RESTAURANT_CREATED');
    expect(actions).toContain('RESTAURANT_SUSPENDED');
    expect(actions).toContain('RESTAURANT_REACTIVATED');
  });

  it('3, 4 & 5. Manager can view/update own restaurant, cannot change status or another restaurant', async () => {
    const mgrAgent = request.agent(app.getHttpServer());
    await mgrAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(200);

    const viewRes = await mgrAgent.get('/api/manager/restaurant').expect(200);
    expect(viewRes.body.id).toBe(restaurantAId);

    const updateRes = await mgrAgent
      .patch('/api/manager/restaurant')
      .set('X-CSRF-Protection', '1')
      .send({ city: 'Bhavnagar', isOpen: false })
      .expect(200);
    expect(updateRes.body.city).toBe('Bhavnagar');
    expect(updateRes.body.isOpen).toBe(false);

    // Forbidden field (status) rejected by whitelist
    await mgrAgent
      .patch('/api/manager/restaurant')
      .set('X-CSRF-Protection', '1')
      .send({ status: 'SUSPENDED' })
      .expect(400);

    // Cross-restaurant modification rejected
    await mgrAgent
      .patch(`/api/manager/restaurants/${restaurantBId}`)
      .set('X-CSRF-Protection', '1')
      .send({ city: 'Hacked' })
      .expect(403);
  });

  it('6 & 7. Manager can create/update own branches and cannot access another restaurant branch', async () => {
    const mgrAgent = request.agent(app.getHttpServer());
    await mgrAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(200);

    const createBranchRes = await mgrAgent
      .post('/api/manager/branches')
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'Waghawadi Outlet',
        code: `WAG-${runId}`,
        address: 'Waghawadi Rd, Bhavnagar',
        phone: '9777700002',
      })
      .expect(201);

    const branchId = createBranchRes.body.id as string;

    const patchBranchRes = await mgrAgent
      .patch(`/api/manager/branches/${branchId}`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Waghawadi Main Outlet' })
      .expect(200);
    expect(patchBranchRes.body.name).toBe('Waghawadi Main Outlet');

    // Cross-restaurant branch access blocked
    await mgrAgent.get(`/api/manager/branches/${branchB1Id}`).expect(403);
    await mgrAgent
      .patch(`/api/manager/branches/${branchB1Id}`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Hacked Branch' })
      .expect(403);
  });

  it('8, 9, 10, 11 & 12. Manager can create/deactivate Kitchen Staff, role escalation & cross-branch assignment blocked', async () => {
    const mgrAgent = request.agent(app.getHttpServer());
    await mgrAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: managerAEmail,
        password: testPassword,
        portal: 'manager',
      })
      .expect(200);

    // Role escalation attempt blocked
    await mgrAgent
      .post('/api/manager/staff')
      .set('X-CSRF-Protection', '1')
      .send({
        fullName: 'Escalation Attempt',
        email: `esc-${runId}@test.local`,
        branchId: branchA1Id,
        password: testPassword,
        role: 'SUPER_ADMIN',
      })
      .expect(400);

    // Cross-restaurant branch assignment blocked
    await mgrAgent
      .post('/api/manager/staff')
      .set('X-CSRF-Protection', '1')
      .send({
        fullName: 'Cross Branch Staff',
        email: `cross-${runId}@test.local`,
        branchId: branchB1Id,
        password: testPassword,
      })
      .expect(403);

    // Valid Kitchen Staff creation
    const staffEmail = `kitchen-staff-${runId}@test.local`;
    const createStaffRes = await mgrAgent
      .post('/api/manager/staff')
      .set('X-CSRF-Protection', '1')
      .send({
        fullName: 'Ramesh Chef',
        email: staffEmail,
        branchId: branchA1Id,
        password: testPassword,
      })
      .expect(201);

    const staffUserId = createStaffRes.body.userId as string;
    createdUserIds.push(staffUserId);
    expect(createStaffRes.body.roles).toEqual([RoleName.KITCHEN_STAFF]);

    // Created Kitchen Staff can log in and access their branch queue
    const kitchenAgent = request.agent(app.getHttpServer());
    await kitchenAgent
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: staffEmail,
        password: testPassword,
        portal: 'kitchen',
      })
      .expect(200);
    await kitchenAgent
      .get(`/api/kitchen/branches/${branchA1Id}/queue`)
      .expect(200);

    // Manager deactivates Kitchen Staff -> existing session & future logins rejected
    await mgrAgent
      .post(`/api/manager/staff/${staffUserId}/deactivate`)
      .set('X-CSRF-Protection', '1')
      .send({})
      .expect(200);

    await kitchenAgent
      .get(`/api/kitchen/branches/${branchA1Id}/queue`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-CSRF-Protection', '1')
      .send({
        email: staffEmail,
        password: testPassword,
        portal: 'kitchen',
      })
      .expect(401);

    // Audit log check for staff creation & deactivation
    const staffLogs = await prisma.auditLog.findMany({
      where: { restaurantId: restaurantAId, entityId: staffUserId },
    });
    const actions = staffLogs.map((l) => l.action);
    expect(actions).toContain('STAFF_CREATED');
    expect(actions).toContain('STAFF_DEACTIVATED');
  });
});
