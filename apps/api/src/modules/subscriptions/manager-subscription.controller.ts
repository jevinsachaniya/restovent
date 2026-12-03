import {
  Body,
  Controller,
  Get,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AllowExpiredSubscription } from '../../common/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { InitiateRenewalDto } from './dto/subscriptions.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.SUBSCRIPTION_READ)
@RequireTenantScope()
@AllowExpiredSubscription()
@Controller('manager/subscription')
export class ManagerSubscriptionController {
  constructor(private readonly service: SubscriptionsService) {}

  @Get()
  getOwnSubscription(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.getManagerSubscription(req.tenantContext!.restaurantId);
  }

  @Post('renew')
  initiateRenewal(
    @Body() dto: InitiateRenewalDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.initiateRenewalByManager(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }
}
