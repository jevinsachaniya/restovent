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
import { CategoriesService } from './categories.service.js';
import {
  CreateCategoryDto,
  ReorderCategoriesDto,
  UpdateCategoryDto,
} from './dto/categories.dto.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.MENU_MANAGE)
@RequireTenantScope()
@Controller('manager/menu/categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  list(
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.list(req.tenantContext!.restaurantId);
  }

  @Post()
  create(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.create(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch('reorder')
  reorder(
    @Body() dto: ReorderCategoriesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.reorder(
      req.tenantContext!.restaurantId,
      dto.orderedIds,
      user.userId,
      req.ip,
    );
  }

  @Patch(':categoryId')
  update(
    @Param('categoryId') categoryId: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      categoryId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Post(':categoryId/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      categoryId,
      { isActive: true },
      user.userId,
      req.ip,
    );
  }

  @Post(':categoryId/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      categoryId,
      { isActive: false },
      user.userId,
      req.ip,
    );
  }

  @Delete(':categoryId')
  remove(
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.softDelete(
      req.tenantContext!.restaurantId,
      categoryId,
      user.userId,
      req.ip,
    );
  }
}
