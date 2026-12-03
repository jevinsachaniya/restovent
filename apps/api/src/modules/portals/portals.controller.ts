import { Controller, Get, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';

@Controller()
export class PortalsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('customer/public-check')
  customerPublicCheck() {
    return {
      portal: 'customer',
      requiresInternalLogin: false,
    };
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Permissions(PermissionCode.PLATFORM_RESTAURANTS_MANAGE)
  @Get('super-admin/overview')
  async superAdminOverview(@CurrentUser() user: AuthenticatedUser) {
    const restaurantCount = await this.prisma.restaurant.count();
    return {
      portal: 'super-admin',
      adminUserId: user.userId,
      restaurantCount,
    };
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @Permissions(PermissionCode.RESTAURANT_READ)
  @RequireTenantScope()
  @Get('manager/restaurants/:restaurantId/summary')
  async managerRestaurantSummary(
    @Param('restaurantId') restaurantId: string,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    const scopedRestaurantId = req.tenantContext?.restaurantId ?? restaurantId;
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: scopedRestaurantId },
      select: { id: true, name: true, slug: true, status: true },
    });
    return {
      portal: 'manager',
      restaurant,
    };
  }

  @Roles(RoleName.KITCHEN_STAFF, RoleName.RESTAURANT_MANAGER)
  @Permissions(PermissionCode.KITCHEN_ORDERS_READ)
  @RequireTenantScope({ requireBranch: true })
  @Get('kitchen/branches/:branchId/queue')
  async kitchenBranchQueue(
    @Param('branchId') branchId: string,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    const scopedRestaurantId = req.tenantContext?.restaurantId;
    const scopedBranchId = req.tenantContext?.branchId ?? branchId;
    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId: scopedRestaurantId,
        branchId: scopedBranchId,
        status: { in: ['ACCEPTED', 'PREPARING'] },
      },
      select: { id: true, orderNumber: true, status: true },
    });
    return {
      portal: 'kitchen',
      branchId: scopedBranchId,
      orders,
    };
  }
}
