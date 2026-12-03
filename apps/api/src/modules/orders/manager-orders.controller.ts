import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { RejectOrderDto } from './dto/orders.dto.js';
import { OrdersService } from './orders.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.ORDERS_MANAGE)
@RequireTenantScope()
@Controller('manager/orders')
export class ManagerOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(
    @Query('status') status: OrderStatus | undefined,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.ordersService.listManagerOrders(
      req.tenantContext!.restaurantId,
      status,
    );
  }

  @Get(':orderId')
  getById(
    @Param('orderId') orderId: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.ordersService.getManagerOrder(
      req.tenantContext!.restaurantId,
      orderId,
    );
  }

  @Post(':orderId/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.ordersService.acceptOrder(
      req.tenantContext!.restaurantId,
      orderId,
      user.userId,
      req.ip,
    );
  }

  @Post(':orderId/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('orderId') orderId: string,
    @Body() dto: RejectOrderDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.ordersService.rejectOrder(
      req.tenantContext!.restaurantId,
      orderId,
      dto.reason,
      user.userId,
      req.ip,
    );
  }

  @Post(':orderId/serve')
  @HttpCode(HttpStatus.OK)
  serve(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.ordersService.markServed(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      orderId,
      user.userId,
      req.ip,
    );
  }
}
