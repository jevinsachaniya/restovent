import { Body, Controller, Get, Param, Patch, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { UpdateRestaurantProfileDto } from './dto/update-restaurant-profile.dto.js';
import { RestaurantsService } from './restaurants.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Controller('manager')
export class RestaurantsController {
  constructor(private readonly service: RestaurantsService) {}

  @Permissions(PermissionCode.RESTAURANT_READ)
  @RequireTenantScope()
  @Get('restaurant')
  getOwnProfile(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.getProfile(req.tenantContext!.restaurantId);
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Patch('restaurant')
  updateOwnProfile(
    @Body() dto: UpdateRestaurantProfileDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.updateProfile(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Patch('restaurants/:restaurantId')
  updateById(
    @Param('restaurantId') _restaurantId: string,
    @Body() dto: UpdateRestaurantProfileDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.updateProfile(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }
}
