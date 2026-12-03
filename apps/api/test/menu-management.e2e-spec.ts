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

describe('Menu Management & Public Digital Menu (e2e)', () => {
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
  let suspendedSlug: string;

  let managerAEmail: string;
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
    const managerRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.RESTAURANT_MANAGER },
    });

    restaurantASlug = `w4-rest-a-${runId}`;
    const restA = await prisma.restaurant.create({
      data: {
        name: `W4 Rest A ${runId}`,
        slug: restaurantASlug,
        email: `w4-a-${runId}@test.local`,
        phone: '9888800011',
        city: 'Bhavnagar',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantAId = restA.id;
    createdRestaurantIds.push(restA.id);

    const bA1 = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Main A',
        code: `MA4-${runId}`,
        isPrimary: true,
      },
    });
    branchA1Id = bA1.id;

    managerAEmail = `mgr-a-w4-${runId}@test.local`;
    const mgrA = await prisma.user.create({
      data: {
        email: managerAEmail,
        passwordHash,
        fullName: 'W4 Manager A',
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
        name: `W4 Rest B ${runId}`,
        slug: `w4-rest-b-${runId}`,
        email: `w4-b-${runId}@test.local`,
        phone: '9888800012',
        status: RestaurantStatus.ACTIVE,
      },
    });
    restaurantBId = restB.id;
    createdRestaurantIds.push(restB.id);

    managerBEmail = `mgr-b-w4-${runId}@test.local`;
    const mgrB = await prisma.user.create({
      data: {
        email: managerBEmail,
        passwordHash,
        fullName: 'W4 Manager B',
        scope: UserScope.RESTAURANT_STAFF,
        isActive: true,
      },
    });
    createdUserIds.push(mgrB.id);
    await prisma.restaurantUser.create({
      data: {
        restaurantId: restaurantBId,
        branchId: null,
        userId: mgrB.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: {
        userId: mgrB.id,
        roleId: managerRole.id,
        restaurantId: restaurantBId,
      },
    });

    suspendedSlug = `w4-susp-${runId}`;
    const restSuspended = await prisma.restaurant.create({
      data: {
        name: `W4 Suspended ${runId}`,
        slug: suspendedSlug,
        email: `w4-susp-${runId}@test.local`,
        phone: '9888800013',
        status: RestaurantStatus.SUSPENDED,
      },
    });
    createdRestaurantIds.push(restSuspended.id);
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

  it('1-14. Complete menu CRUD, validation, tenant isolation, public menu filtering, and audit logs', async () => {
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

    // 1. Manager creates category
    const catRes = await agentA
      .post('/api/manager/menu/categories')
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Kathiyawadi', description: 'Traditional specials' })
      .expect(201);
    const catAId = catRes.body.id as string;

    const inactiveCatRes = await agentA
      .post('/api/manager/menu/categories')
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Hidden Seasonal', isActive: false })
      .expect(201);
    const inactiveCatId = inactiveCatRes.body.id as string;

    // 2. Manager updates category
    const catUpdateRes = await agentA
      .patch(`/api/manager/menu/categories/${catAId}`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Kathiyawadi Specials' })
      .expect(200);
    expect(catUpdateRes.body.name).toBe('Kathiyawadi Specials');

    // 3. Manager B cannot modify Restaurant A's category
    await agentB
      .patch(`/api/manager/menu/categories/${catAId}`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Hijacked' })
      .expect(404);

    // 5. Invalid prices rejected
    await agentA
      .post('/api/manager/menu/items')
      .set('X-CSRF-Protection', '1')
      .send({ categoryId: catAId, name: 'Bad Price', basePrice: -10 })
      .expect(400);
    await agentA
      .post('/api/manager/menu/items')
      .set('X-CSRF-Protection', '1')
      .send({ categoryId: catAId, name: 'Zero Price', basePrice: 0 })
      .expect(400);

    // 4. Manager creates menu items (1 available, 1 unavailable, 1 in inactive category)
    const itemRes = await agentA
      .post('/api/manager/menu/items')
      .set('X-CSRF-Protection', '1')
      .send({
        categoryId: catAId,
        name: 'Sev Tameta',
        description: 'Classic Bhavnagar dish',
        basePrice: 140,
        foodLabel: 'JAIN',
        prepTimeMinutes: 15,
      })
      .expect(201);
    const itemAId = itemRes.body.id as string;
    expect(itemRes.body.foodLabel).toBe('JAIN');

    const unavailItemRes = await agentA
      .post('/api/manager/menu/items')
      .set('X-CSRF-Protection', '1')
      .send({
        categoryId: catAId,
        name: 'Sold Out Item',
        basePrice: 180,
        isAvailable: false,
      })
      .expect(201);

    await agentA
      .post('/api/manager/menu/items')
      .set('X-CSRF-Protection', '1')
      .send({
        categoryId: inactiveCatId,
        name: 'Hidden Category Item',
        basePrice: 200,
      })
      .expect(201);

    // 6. Manager B cannot access Restaurant A's item
    await agentB.get(`/api/manager/menu/items/${itemAId}`).expect(404);

    // 7. Item availability changes (toggle off then back on, plus branch availability)
    const toggleOff = await agentA
      .patch(`/api/manager/menu/items/${itemAId}/availability`)
      .set('X-CSRF-Protection', '1')
      .send({ isAvailable: false })
      .expect(200);
    expect(toggleOff.body.isAvailable).toBe(false);

    const toggleOn = await agentA
      .patch(`/api/manager/menu/items/${itemAId}/availability`)
      .set('X-CSRF-Protection', '1')
      .send({ isAvailable: true })
      .expect(200);
    expect(toggleOn.body.isAvailable).toBe(true);

    // 8. Variants validated & created
    await agentA
      .post(`/api/manager/menu/items/${itemAId}/variants`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Bad Variant', price: 0 })
      .expect(400);

    const varRes = await agentA
      .post(`/api/manager/menu/items/${itemAId}/variants`)
      .set('X-CSRF-Protection', '1')
      .send({ name: 'Full Plate', price: 210, isDefault: true })
      .expect(201);
    expect(varRes.body.name).toBe('Full Plate');

    // 9. Add-on selection constraints enforced
    await agentA
      .post(`/api/manager/menu/items/${itemAId}/addon-groups`)
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'Invalid Range',
        minSelections: 3,
        maxSelections: 1,
      })
      .expect(400);

    await agentA
      .post(`/api/manager/menu/items/${itemAId}/addon-groups`)
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'Required Zero Min',
        isRequired: true,
        minSelections: 0,
        maxSelections: 2,
      })
      .expect(400);

    const groupRes = await agentA
      .post(`/api/manager/menu/items/${itemAId}/addon-groups`)
      .set('X-CSRF-Protection', '1')
      .send({
        name: 'Extra Toppings',
        isRequired: false,
        minSelections: 0,
        maxSelections: 2,
      })
      .expect(201);
    const groupId = groupRes.body.id as string;

    await agentA
      .post(`/api/manager/menu/items/${itemAId}/addons`)
      .set('X-CSRF-Protection', '1')
      .send({ groupId, name: 'Extra Sev', price: 25 })
      .expect(201);

    // 10. Cross-restaurant add-on attachment rejected
    await agentB
      .post(`/api/manager/menu/items/${itemAId}/addons`)
      .set('X-CSRF-Protection', '1')
      .send({ groupId, name: 'Cross Tenant Addon', price: 10 })
      .expect(403);

    // 11 & 13. Public menu exposes only active categories and available items, no private data
    const publicRes = await request(app.getHttpServer())
      .get(`/api/public/restaurants/${restaurantASlug}/menu`)
      .expect(200);

    expect(publicRes.body.restaurant.slug).toBe(restaurantASlug);
    expect(publicRes.body.restaurant.email).toBeUndefined();
    expect(publicRes.body.restaurant.phone).toBeUndefined();

    const catNames = (publicRes.body.categories as { name: string }[]).map(
      (c) => c.name,
    );
    expect(catNames).toContain('Kathiyawadi Specials');
    expect(catNames).not.toContain('Hidden Seasonal');

    const visibleItems = publicRes.body.categories[0].items as {
      id: string;
      name: string;
    }[];
    expect(visibleItems.map((i) => i.name)).toContain('Sev Tameta');
    expect(visibleItems.map((i) => i.name)).not.toContain('Sold Out Item');

    // Unavailable item endpoint returns 404
    await request(app.getHttpServer())
      .get(
        `/api/public/restaurants/${restaurantASlug}/menu/items/${unavailItemRes.body.id}`,
      )
      .expect(404);

    // Branch-specific unavailability respected
    await agentA
      .patch(`/api/manager/menu/items/${itemAId}/availability`)
      .set('X-CSRF-Protection', '1')
      .send({ isAvailable: false, branchId: branchA1Id })
      .expect(200);

    const branchMenuRes = await request(app.getHttpServer())
      .get(
        `/api/public/restaurants/${restaurantASlug}/menu?branchId=${branchA1Id}`,
      )
      .expect(200);
    expect(branchMenuRes.body.categories[0].items).toHaveLength(0);

    // 12. Suspended restaurant menu is not publicly accessible
    await request(app.getHttpServer())
      .get(`/api/public/restaurants/${suspendedSlug}/menu`)
      .expect(404);

    // 14. Audit logs recorded
    const logs = await prisma.auditLog.findMany({
      where: { restaurantId: restaurantAId },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain('CATEGORY_CREATED');
    expect(actions).toContain('CATEGORY_UPDATED');
    expect(actions).toContain('MENU_ITEM_CREATED');
    expect(actions).toContain('MENU_ITEM_AVAILABILITY_UPDATED');
    expect(actions).toContain('ITEM_VARIANT_CREATED');
    expect(actions).toContain('ADDON_GROUP_CREATED');
    expect(actions).toContain('ADDON_OPTION_CREATED');
  });
});
