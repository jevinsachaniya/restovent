import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import {
  CreateAddonGroupDto,
  CreateAddonOptionDto,
  CreateMenuItemDto,
  CreateVariantDto,
  ListMenuItemsQueryDto,
  ToggleItemAvailabilityDto,
  UpdateAddonGroupDto,
  UpdateAddonOptionDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
} from './dto/menu.dto.js';
import { MenuService } from './menu.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.MENU_MANAGE)
@RequireTenantScope()
@Controller('manager/menu/items')
export class MenuController {
  constructor(private readonly service: MenuService) {}

  @Get()
  list(
    @Query() query: ListMenuItemsQueryDto,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.listItems(req.tenantContext!.restaurantId, query);
  }

  @Post()
  create(
    @Body() dto: CreateMenuItemDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.createItem(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Get(':itemId')
  getById(
    @Param('itemId') itemId: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.getItemById(req.tenantContext!.restaurantId, itemId);
  }

  @Patch(':itemId')
  update(
    @Param('itemId') itemId: string,
    @Body() dto: UpdateMenuItemDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.updateItem(
      req.tenantContext!.restaurantId,
      itemId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch(':itemId/availability')
  toggleAvailability(
    @Param('itemId') itemId: string,
    @Body() dto: ToggleItemAvailabilityDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.toggleAvailability(
      req.tenantContext!.restaurantId,
      itemId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Delete(':itemId')
  remove(
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.softDeleteItem(
      req.tenantContext!.restaurantId,
      itemId,
      user.userId,
      req.ip,
    );
  }

  // Variants
  @Post(':itemId/variants')
  createVariant(
    @Param('itemId') itemId: string,
    @Body() dto: CreateVariantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.createVariant(
      req.tenantContext!.restaurantId,
      itemId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch(':itemId/variants/:variantId')
  updateVariant(
    @Param('itemId') itemId: string,
    @Param('variantId') variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.updateVariant(
      req.tenantContext!.restaurantId,
      itemId,
      variantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Delete(':itemId/variants/:variantId')
  deleteVariant(
    @Param('itemId') itemId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.deleteVariant(
      req.tenantContext!.restaurantId,
      itemId,
      variantId,
      user.userId,
      req.ip,
    );
  }

  // Add-on Groups
  @Post(':itemId/addon-groups')
  createAddonGroup(
    @Param('itemId') itemId: string,
    @Body() dto: CreateAddonGroupDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.createAddonGroup(
      req.tenantContext!.restaurantId,
      itemId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch(':itemId/addon-groups/:groupId')
  updateAddonGroup(
    @Param('itemId') itemId: string,
    @Param('groupId') groupId: string,
    @Body() dto: UpdateAddonGroupDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.updateAddonGroup(
      req.tenantContext!.restaurantId,
      itemId,
      groupId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Delete(':itemId/addon-groups/:groupId')
  deleteAddonGroup(
    @Param('itemId') itemId: string,
    @Param('groupId') groupId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.deleteAddonGroup(
      req.tenantContext!.restaurantId,
      itemId,
      groupId,
      user.userId,
      req.ip,
    );
  }

  // Add-on Options
  @Post(':itemId/addons')
  createAddonOption(
    @Param('itemId') itemId: string,
    @Body() dto: CreateAddonOptionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.createAddonOption(
      req.tenantContext!.restaurantId,
      itemId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch(':itemId/addons/:addonId')
  updateAddonOption(
    @Param('itemId') itemId: string,
    @Param('addonId') addonId: string,
    @Body() dto: UpdateAddonOptionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.updateAddonOption(
      req.tenantContext!.restaurantId,
      itemId,
      addonId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Delete(':itemId/addons/:addonId')
  deleteAddonOption(
    @Param('itemId') itemId: string,
    @Param('addonId') addonId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.deleteAddonOption(
      req.tenantContext!.restaurantId,
      itemId,
      addonId,
      user.userId,
      req.ip,
    );
  }
}
