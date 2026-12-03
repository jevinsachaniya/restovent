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
  AdjustSubscriptionDto,
  CreatePlanDto,
  CreateSubscriptionDto,
  ListSubscriptionPaymentsQueryDto,
  ListSubscriptionsQueryDto,
  RecordManualSubscriptionPaymentDto,
  SubscriptionActionReasonDto,
  UpdatePlanDto,
  VerifySubscriptionPaymentDto,
} from './dto/subscriptions.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Roles(RoleName.SUPER_ADMIN)
@Controller('super-admin')
export class SuperAdminSubscriptionsController {
  constructor(private readonly service: SubscriptionsService) {}

  // Plans
  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Get('plans')
  listPlans() {
    return this.service.listPlans();
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('plans')
  createPlan(
    @Body() dto: CreatePlanDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.createPlan(dto, user.userId, req.ip);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Patch('plans/:planId')
  updatePlan(
    @Param('planId') planId: string,
    @Body() dto: UpdatePlanDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.updatePlan(planId, dto, user.userId, req.ip);
  }

  // Subscriptions
  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Get('subscriptions')
  listSubscriptions(@Query() query: ListSubscriptionsQueryDto) {
    return this.service.listSubscriptions(query);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions')
  createSubscription(
    @Body() dto: CreateSubscriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.createByAdmin(dto, user.userId);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions/jobs/run')
  @HttpCode(HttpStatus.OK)
  runLifecycleJobs() {
    return this.service.processLifecycleAndReminders();
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Get('subscriptions/:id')
  getSubscriptionById(@Param('id') id: string) {
    return this.service.getSubscriptionById(id);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Patch('subscriptions/:id/adjust')
  adjustSubscription(
    @Param('id') id: string,
    @Body() dto: AdjustSubscriptionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.adjustSubscription(id, dto, user.userId, req.ip);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions/:id/suspend')
  @HttpCode(HttpStatus.OK)
  suspendSubscription(
    @Param('id') id: string,
    @Body() dto: SubscriptionActionReasonDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.changeStatusByAdmin(
      id,
      'SUSPENDED',
      dto.reason,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivateSubscription(
    @Param('id') id: string,
    @Body() dto: SubscriptionActionReasonDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.changeStatusByAdmin(
      id,
      'ACTIVE',
      dto.reason,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancelSubscription(
    @Param('id') id: string,
    @Body() dto: SubscriptionActionReasonDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.changeStatusByAdmin(
      id,
      'CANCELLED',
      dto.reason,
      user.userId,
      req.ip,
    );
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('subscriptions/:id/payments/manual')
  recordManualPayment(
    @Param('id') id: string,
    @Body() dto: RecordManualSubscriptionPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.recordManualPaymentByAdmin(
      id,
      dto,
      user.userId,
      req.ip,
    );
  }

  // Payments
  @Permissions(PermissionCode.PLATFORM_PAYMENTS_READ)
  @Get('payments')
  listPayments(@Query() query: ListSubscriptionPaymentsQueryDto) {
    return this.service.listPayments(query);
  }

  @Permissions(PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE)
  @Post('payments/:paymentId/verify')
  @HttpCode(HttpStatus.OK)
  verifyPayment(
    @Param('paymentId') paymentId: string,
    @Body() dto: VerifySubscriptionPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.verifyPaymentByAdmin(
      paymentId,
      dto,
      user.userId,
      req.ip,
    );
  }
}
