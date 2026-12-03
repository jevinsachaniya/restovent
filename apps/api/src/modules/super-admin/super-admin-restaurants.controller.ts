import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import {
  CreateRestaurantByAdminDto,
  CreateRestaurantManagerDto,
  ListRestaurantsQueryDto,
  ReactivateRestaurantDto,
  SuspendRestaurantDto,
  UpdateRestaurantByAdminDto,
} from './dto/super-admin-restaurants.dto.js';
import { SuperAdminRestaurantsService } from './super-admin-restaurants.service.js';

@Roles(RoleName.SUPER_ADMIN)
@Permissions(PermissionCode.PLATFORM_RESTAURANTS_MANAGE)
@Controller('super-admin/restaurants')
export class SuperAdminRestaurantsController {
  constructor(private readonly service: SuperAdminRestaurantsService) {}

  @Get()
  list(@Query() query: ListRestaurantsQueryDto) {
    return this.service.list(query);
  }

  @Post()
  create(
    @Body() dto: CreateRestaurantByAdminDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.create(dto, user.userId, req.ip);
  }

  @Get(':id')
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRestaurantByAdminDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.update(id, dto, user.userId, req.ip);
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.activate(id, user.userId, req.ip);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  suspend(
    @Param('id') id: string,
    @Body() dto: SuspendRestaurantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.suspend(id, dto, user.userId, req.ip);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(
    @Param('id') id: string,
    @Body() dto: ReactivateRestaurantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.reactivate(id, dto, user.userId, req.ip);
  }

  @Post(':id/managers')
  createManager(
    @Param('id') id: string,
    @Body() dto: CreateRestaurantManagerDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.createManager(id, dto, user.userId, req.ip);
  }
}
