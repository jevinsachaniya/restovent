import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RestaurantStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoleName } from '../rbac/rbac.constants.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import {
  CreateRestaurantByAdminDto,
  CreateRestaurantManagerDto,
  ListRestaurantsQueryDto,
  ReactivateRestaurantDto,
  SuspendRestaurantDto,
  UpdateRestaurantByAdminDto,
} from './dto/super-admin-restaurants.dto.js';

@Injectable()
export class SuperAdminRestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  async list(query: ListRestaurantsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.RestaurantWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { slug: { contains: search } },
              { email: { contains: search } },
              { city: { contains: search } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.restaurant.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          slug: true,
          email: true,
          phone: true,
          city: true,
          state: true,
          status: true,
          isOpen: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              branches: true,
              restaurantUsers: true,
            },
          },
        },
      }),
      this.prisma.restaurant.count({ where }),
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

  async create(
    dto: CreateRestaurantByAdminDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const slug = `${this.slugify(dto.name)}-${randomBytes(3).toString('hex')}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: dto.name.trim(),
          slug,
          email: dto.email.trim().toLowerCase(),
          phone: dto.phone.trim(),
          address: dto.address?.trim() ?? null,
          city: dto.city?.trim() ?? null,
          state: dto.state?.trim() ?? null,
          status: dto.status ?? RestaurantStatus.ACTIVE,
        },
      });

      const primaryBranch = await tx.branch.create({
        data: {
          restaurantId: restaurant.id,
          name: 'Main Branch',
          code: 'MAIN',
          address: dto.address?.trim() ?? null,
          phone: dto.phone.trim(),
          isPrimary: true,
          isActive: true,
        },
      });

      return { restaurant, primaryBranch };
    });

    await this.auditLog.log({
      restaurantId: result.restaurant.id,
      actorUserId,
      action: 'RESTAURANT_CREATED',
      entityType: 'Restaurant',
      entityId: result.restaurant.id,
      afterState: {
        name: result.restaurant.name,
        slug: result.restaurant.slug,
        status: result.restaurant.status,
      },
      ipAddress,
    });

    await this.subscriptionsService.createTrialForRestaurant(
      result.restaurant.id,
      'GROWTH_MONTHLY',
      actorUserId,
    );

    return result.restaurant;
  }

  async getById(id: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      include: {
        branches: {
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            code: true,
            address: true,
            phone: true,
            isActive: true,
            isPrimary: true,
            createdAt: true,
          },
        },
        restaurantUsers: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            isActive: true,
            branchId: true,
            branch: { select: { id: true, name: true, code: true } },
            user: {
              select: {
                id: true,
                email: true,
                fullName: true,
                phone: true,
                isActive: true,
                lastLoginAt: true,
                userRoles: {
                  where: { restaurantId: id },
                  select: { role: { select: { name: true } } },
                },
              },
            },
          },
        },
      },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return restaurant;
  }

  async update(
    id: string,
    dto: UpdateRestaurantByAdminDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.restaurant.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    const updated = await this.prisma.restaurant.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.email !== undefined
          ? { email: dto.email.trim().toLowerCase() }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
        ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
        ...(dto.isOpen !== undefined ? { isOpen: dto.isOpen } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId: id,
      actorUserId,
      action: 'RESTAURANT_UPDATED',
      entityType: 'Restaurant',
      entityId: id,
      beforeState: {
        name: existing.name,
        email: existing.email,
        phone: existing.phone,
        city: existing.city,
        state: existing.state,
        isOpen: existing.isOpen,
      },
      afterState: {
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        city: updated.city,
        state: updated.state,
        isOpen: updated.isOpen,
      },
      ipAddress,
    });

    return updated;
  }

  async activate(id: string, actorUserId: string, ipAddress?: string) {
    const existing = await this.prisma.restaurant.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }
    if (existing.status === RestaurantStatus.ACTIVE) {
      return existing;
    }

    const updated = await this.prisma.restaurant.update({
      where: { id },
      data: { status: RestaurantStatus.ACTIVE },
    });

    await this.auditLog.log({
      restaurantId: id,
      actorUserId,
      action: 'RESTAURANT_ACTIVATED',
      entityType: 'Restaurant',
      entityId: id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async suspend(
    id: string,
    dto: SuspendRestaurantDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.restaurant.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }
    if (existing.status === RestaurantStatus.SUSPENDED) {
      throw new BadRequestException('Restaurant is already suspended');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const rest = await tx.restaurant.update({
        where: { id },
        data: { status: RestaurantStatus.SUSPENDED },
      });

      // Revoke active sessions for staff of this suspended restaurant
      const staff = await tx.restaurantUser.findMany({
        where: { restaurantId: id },
        select: { userId: true },
      });
      if (staff.length > 0) {
        await tx.authSession.updateMany({
          where: {
            userId: { in: staff.map((s) => s.userId) },
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }

      return rest;
    });

    await this.auditLog.log({
      restaurantId: id,
      actorUserId,
      action: 'RESTAURANT_SUSPENDED',
      entityType: 'Restaurant',
      entityId: id,
      reason: dto.reason.trim(),
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async reactivate(
    id: string,
    dto: ReactivateRestaurantDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.restaurant.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }
    if (existing.status !== RestaurantStatus.SUSPENDED) {
      throw new BadRequestException('Only suspended restaurants can be reactivated');
    }

    const updated = await this.prisma.restaurant.update({
      where: { id },
      data: { status: RestaurantStatus.ACTIVE },
    });

    await this.auditLog.log({
      restaurantId: id,
      actorUserId,
      action: 'RESTAURANT_REACTIVATED',
      entityType: 'Restaurant',
      entityId: id,
      reason: dto.reason?.trim() ?? null,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async createManager(
    restaurantId: string,
    dto: CreateRestaurantManagerDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('A user with this email already exists');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const managerRole = await tx.role.upsert({
        where: { name: RoleName.RESTAURANT_MANAGER },
        update: { isSystem: true },
        create: {
          name: RoleName.RESTAURANT_MANAGER,
          description: 'System role: RESTAURANT_MANAGER',
          isSystem: true,
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() || null,
          scope: UserScope.RESTAURANT_STAFF,
          isActive: true,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
        },
      });

      await tx.restaurantUser.create({
        data: {
          restaurantId,
          userId: user.id,
          branchId: null,
          isActive: true,
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: managerRole.id,
          restaurantId,
        },
      });

      return user;
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'MANAGER_CREATED_BY_ADMIN',
      entityType: 'User',
      entityId: created.id,
      afterState: {
        email: created.email,
        fullName: created.fullName,
        role: RoleName.RESTAURANT_MANAGER,
      },
      ipAddress,
    });

    return created;
  }

  private slugify(value: string): string {
    return (
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'restaurant'
    );
  }
}
