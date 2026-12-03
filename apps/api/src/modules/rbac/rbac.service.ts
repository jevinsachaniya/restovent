import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PermissionCode,
  ROLE_PERMISSIONS_MAP,
  RoleName,
  RoleNameType,
} from './rbac.constants.js';

@Injectable()
export class RbacService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    if (process.env.DATABASE_URL) {
      await this.ensureSystemRolesAndPermissions();
    }
  }

  async ensureSystemRolesAndPermissions(): Promise<void> {
    const allPermissionCodes = Object.values(PermissionCode);

    await this.prisma.permission.createMany({
      data: allPermissionCodes.map((code) => ({
        code,
        description: `System permission: ${code}`,
      })),
      skipDuplicates: true,
    });

    const permissions = await this.prisma.permission.findMany({
      where: { code: { in: allPermissionCodes } },
    });
    const permByCode = new Map(permissions.map((p) => [p.code, p.id]));

    const allRoleNames = Object.values(RoleName);
    await this.prisma.role.createMany({
      data: allRoleNames.map((name) => ({
        name,
        description: `System role: ${name}`,
        isSystem: true,
      })),
      skipDuplicates: true,
    });

    const roles = await this.prisma.role.findMany({
      where: { name: { in: allRoleNames } },
    });
    const roleByName = new Map(roles.map((r) => [r.name, r.id]));

    const rolePermPairs: { roleId: string; permissionId: string }[] = [];
    for (const roleName of allRoleNames) {
      const roleId = roleByName.get(roleName);
      if (!roleId) continue;

      const targetPermCodes = ROLE_PERMISSIONS_MAP[roleName as RoleNameType];
      for (const permCode of targetPermCodes) {
        const permissionId = permByCode.get(permCode);
        if (permissionId) {
          rolePermPairs.push({ roleId, permissionId });
        }
      }
    }

    if (rolePermPairs.length > 0) {
      await this.prisma.rolePermission.createMany({
        data: rolePermPairs,
        skipDuplicates: true,
      });
    }
  }

  async getUserAuthorizationContext(
    userId: string,
    restaurantId?: string | null,
  ): Promise<{ roles: string[]; permissions: string[] }> {
    const userRoles = await this.prisma.userRole.findMany({
      where: {
        userId,
        OR: restaurantId
          ? [{ restaurantId }, { restaurantId: null }]
          : [{ restaurantId: null }],
      },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    const roles = new Set<string>();
    const permissions = new Set<string>();

    for (const ur of userRoles) {
      roles.add(ur.role.name);
      for (const rp of ur.role.rolePermissions) {
        permissions.add(rp.permission.code);
      }
    }

    return {
      roles: Array.from(roles),
      permissions: Array.from(permissions),
    };
  }
}
