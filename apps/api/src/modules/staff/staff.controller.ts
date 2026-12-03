import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { CreateStaffDto, UpdateStaffDto } from './dto/staff.dto.js';
import { StaffService } from './staff.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Controller('manager/staff')
export class StaffController {
  constructor(private readonly service: StaffService) {}

  @Permissions(PermissionCode.RESTAURANT_READ)
  @RequireTenantScope()
  @Get()
  list(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.list(req.tenantContext!.restaurantId);
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Post()
  create(
    @Body() dto: CreateStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.createKitchenStaff(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_READ)
  @RequireTenantScope()
  @Get(':staffUserId')
  getById(
    @Param('staffUserId') staffUserId: string,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.getById(req.tenantContext!.restaurantId, staffUserId);
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Patch(':staffUserId')
  update(
    @Param('staffUserId') staffUserId: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      staffUserId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Post(':staffUserId/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('staffUserId') staffUserId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.setActive(
      req.tenantContext!.restaurantId,
      staffUserId,
      true,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Post(':staffUserId/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Param('staffUserId') staffUserId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.setActive(
      req.tenantContext!.restaurantId,
      staffUserId,
      false,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Delete(':staffUserId')
  revoke(
    @Param('staffUserId') staffUserId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.setActive(
      req.tenantContext!.restaurantId,
      staffUserId,
      false,
      user.userId,
      req.ip,
    );
  }
}
