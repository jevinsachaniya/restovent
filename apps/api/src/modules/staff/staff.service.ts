import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoleName } from '../rbac/rbac.constants.js';
import { RbacService } from '../rbac/rbac.service.js';
import { CreateStaffDto, UpdateStaffDto } from './dto/staff.dto.js';

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly rbacService: RbacService,
  ) {}

  async list(restaurantId: string) {
    const memberships = await this.prisma.restaurantUser.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        isActive: true,
        branchId: true,
        createdAt: true,
        branch: {
          select: { id: true, name: true, code: true, isActive: true },
        },
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            isActive: true,
            lastLoginAt: true,
            userRoles: {
              where: { restaurantId },
              select: { role: { select: { name: true } } },
            },
          },
        },
      },
    });

    return memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      email: m.user.email,
      fullName: m.user.fullName,
      phone: m.user.phone,
      isActive: m.isActive && m.user.isActive,
      branch: m.branch,
      roles: m.user.userRoles.map((ur) => ur.role.name),
      lastLoginAt: m.user.lastLoginAt,
      createdAt: m.createdAt,
    }));
  }

  async createKitchenStaff(
    restaurantId: string,
    dto: CreateStaffDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('A user with this email already exists');
    }

    const branch = await this.prisma.branch.findUnique({
      where: { id: dto.branchId },
      select: { id: true, restaurantId: true, isActive: true },
    });
    if (!branch || branch.restaurantId !== restaurantId) {
      throw new ForbiddenException(
        'Cannot assign staff to a branch outside your restaurant',
      );
    }

    await this.rbacService.ensureSystemRolesAndPermissions();
    const kitchenRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: RoleName.KITCHEN_STAFF },
    });

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() ?? null,
          scope: UserScope.RESTAURANT_STAFF,
          isActive: true,
        },
      });

      const membership = await tx.restaurantUser.create({
        data: {
          restaurantId,
          branchId: branch.id,
          userId: user.id,
          isActive: true,
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: kitchenRole.id,
          restaurantId,
        },
      });

      return { user, membership };
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'STAFF_CREATED',
      entityType: 'User',
      entityId: created.user.id,
      afterState: {
        email: created.user.email,
        fullName: created.user.fullName,
        branchId: branch.id,
        role: RoleName.KITCHEN_STAFF,
      },
      ipAddress,
    });

    return {
      userId: created.user.id,
      email: created.user.email,
      fullName: created.user.fullName,
      phone: created.user.phone,
      branchId: branch.id,
      roles: [RoleName.KITCHEN_STAFF],
      isActive: true,
      emailInvitationSent: false,
    };
  }

  async getById(restaurantId: string, staffUserId: string) {
    const membership = await this.prisma.restaurantUser.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId,
          userId: staffUserId,
        },
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true, isActive: true },
        },
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
            userRoles: {
              where: { restaurantId },
              select: { role: { select: { name: true } } },
            },
          },
        },
      },
    });

    if (!membership) {
      throw new NotFoundException('Staff member not found in this restaurant');
    }

    return {
      membershipId: membership.id,
      userId: membership.user.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      phone: membership.user.phone,
      isActive: membership.isActive && membership.user.isActive,
      branch: membership.branch,
      roles: membership.user.userRoles.map((ur) => ur.role.name),
      lastLoginAt: membership.user.lastLoginAt,
      createdAt: membership.user.createdAt,
    };
  }

  async update(
    restaurantId: string,
    staffUserId: string,
    dto: UpdateStaffDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const membership = await this.prisma.restaurantUser.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId,
          userId: staffUserId,
        },
      },
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
      },
    });

    if (!membership) {
      throw new NotFoundException('Staff member not found in this restaurant');
    }

    if (dto.branchId !== undefined) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: dto.branchId },
        select: { id: true, restaurantId: true },
      });
      if (!branch || branch.restaurantId !== restaurantId) {
        throw new ForbiddenException(
          'Cannot assign staff to a branch outside your restaurant',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (dto.fullName !== undefined || dto.phone !== undefined) {
        await tx.user.update({
          where: { id: staffUserId },
          data: {
            ...(dto.fullName !== undefined
              ? { fullName: dto.fullName.trim() }
              : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          },
        });
      }

      if (dto.branchId !== undefined) {
        await tx.restaurantUser.update({
          where: { id: membership.id },
          data: { branchId: dto.branchId },
        });
      }
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'STAFF_UPDATED',
      entityType: 'User',
      entityId: staffUserId,
      beforeState: {
        fullName: membership.user.fullName,
        phone: membership.user.phone,
        branchId: membership.branchId,
      },
      afterState: {
        fullName: dto.fullName ?? membership.user.fullName,
        phone: dto.phone ?? membership.user.phone,
        branchId: dto.branchId ?? membership.branchId,
      },
      ipAddress,
    });

    return this.getById(restaurantId, staffUserId);
  }

  async setActive(
    restaurantId: string,
    staffUserId: string,
    isActive: boolean,
    actorUserId: string,
    ipAddress?: string,
  ) {
    if (staffUserId === actorUserId && !isActive) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const membership = await this.prisma.restaurantUser.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId,
          userId: staffUserId,
        },
      },
      include: { user: { select: { isActive: true } } },
    });

    if (!membership) {
      throw new NotFoundException('Staff member not found in this restaurant');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.restaurantUser.update({
        where: { id: membership.id },
        data: { isActive },
      });

      await tx.user.update({
        where: { id: staffUserId },
        data: { isActive },
      });

      if (!isActive) {
        await tx.authSession.updateMany({
          where: { userId: staffUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: isActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
      entityType: 'User',
      entityId: staffUserId,
      beforeState: { isActive: membership.isActive && membership.user.isActive },
      afterState: { isActive },
      ipAddress,
    });

    return this.getById(restaurantId, staffUserId);
  }
}
