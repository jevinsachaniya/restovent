import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import { RoleName } from '../rbac/rbac.constants.js';
import { NotificationsService } from './notifications.service.js';

@RequireTenantScope()
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Roles(RoleName.RESTAURANT_MANAGER)
  @Get('manager/notifications')
  listManager(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.listByPortal(
      req.tenantContext!.restaurantId,
      'manager',
    );
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @Post('manager/notifications/:id/read')
  @HttpCode(HttpStatus.OK)
  markManagerRead(
    @Param('id') id: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.markRead(
      req.tenantContext!.restaurantId,
      id,
    );
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @Post('manager/notifications/read-all')
  @HttpCode(HttpStatus.OK)
  markAllManagerRead(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.markAllRead(
      req.tenantContext!.restaurantId,
      'manager',
    );
  }

  @Roles(RoleName.KITCHEN_STAFF, RoleName.RESTAURANT_MANAGER)
  @Get('kitchen/notifications')
  listKitchen(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.listByPortal(
      req.tenantContext!.restaurantId,
      'kitchen',
    );
  }

  @Roles(RoleName.KITCHEN_STAFF, RoleName.RESTAURANT_MANAGER)
  @Post('kitchen/notifications/:id/read')
  @HttpCode(HttpStatus.OK)
  markKitchenRead(
    @Param('id') id: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.markRead(
      req.tenantContext!.restaurantId,
      id,
    );
  }

  @Roles(RoleName.KITCHEN_STAFF, RoleName.RESTAURANT_MANAGER)
  @Post('kitchen/notifications/read-all')
  @HttpCode(HttpStatus.OK)
  markAllKitchenRead(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.notificationsService.markAllRead(
      req.tenantContext!.restaurantId,
      'kitchen',
    );
  }
}
