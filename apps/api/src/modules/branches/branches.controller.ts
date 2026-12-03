import {
  Body,
  Controller,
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
import { BranchesService } from './branches.service.js';
import { CreateBranchDto, UpdateBranchDto } from './dto/branches.dto.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Controller('manager/branches')
export class BranchesController {
  constructor(private readonly service: BranchesService) {}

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
    @Body() dto: CreateBranchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.create(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_READ)
  @RequireTenantScope()
  @Get(':branchId')
  getById(
    @Param('branchId') branchId: string,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.getById(req.tenantContext!.restaurantId, branchId);
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Patch(':branchId')
  update(
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      branchId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Post(':branchId/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.setActive(
      req.tenantContext!.restaurantId,
      branchId,
      true,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.RESTAURANT_UPDATE)
  @RequireTenantScope()
  @Post(':branchId/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.service.setActive(
      req.tenantContext!.restaurantId,
      branchId,
      false,
      user.userId,
      req.ip,
    );
  }
}
