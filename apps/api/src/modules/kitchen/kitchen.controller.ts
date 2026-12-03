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
import { StartPreparationDto, UpdateEtaDto } from './dto/kitchen.dto.js';
import { KitchenService } from './kitchen.service.js';

@Roles(RoleName.KITCHEN_STAFF)
@RequireTenantScope({ requireBranch: true })
@Controller('kitchen')
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Permissions(PermissionCode.KITCHEN_ORDERS_READ)
  @Get('queue')
  getQueue(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.kitchenService.getQueue(
      req.tenantContext!.restaurantId,
      req.tenantContext!.branchId!,
    );
  }

  @Permissions(PermissionCode.KITCHEN_ORDERS_UPDATE)
  @Post('orders/:orderId/start')
  @HttpCode(HttpStatus.OK)
  startPreparation(
    @Param('orderId') orderId: string,
    @Body() dto: StartPreparationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.kitchenService.startPreparation(
      req.tenantContext!.restaurantId,
      req.tenantContext!.branchId!,
      orderId,
      dto,
      user.userId,
    );
  }

  @Permissions(PermissionCode.KITCHEN_ORDERS_UPDATE)
  @Patch('orders/:orderId/eta')
  updateEta(
    @Param('orderId') orderId: string,
    @Body() dto: UpdateEtaDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.kitchenService.updateEta(
      req.tenantContext!.restaurantId,
      req.tenantContext!.branchId!,
      orderId,
      dto,
      user.userId,
    );
  }

  @Permissions(PermissionCode.KITCHEN_ORDERS_UPDATE)
  @Post('orders/:orderId/ready')
  @HttpCode(HttpStatus.OK)
  markReady(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.kitchenService.markReady(
      req.tenantContext!.restaurantId,
      req.tenantContext!.branchId!,
      orderId,
      user.userId,
    );
  }
}
