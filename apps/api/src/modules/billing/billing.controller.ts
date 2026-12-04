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
import { BillingService } from './billing.service.js';
import {
  CreateTaxConfigDto,
  GenerateBillDto,
  RecordBillPaymentDto,
  UpdateBillingSettingsDto,
  UpdateTaxConfigDto,
} from './dto/billing.dto.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.BILLING_MANAGE)
@RequireTenantScope()
@Controller('manager/billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('tax-configs')
  listTaxConfigs(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.listTaxConfigs(req.tenantContext!.restaurantId);
  }

  @Post('tax-configs')
  createTaxConfig(
    @Body() dto: CreateTaxConfigDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.createTaxConfig(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch('tax-configs/:configId')
  updateTaxConfig(
    @Param('configId') configId: string,
    @Body() dto: UpdateTaxConfigDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.updateTaxConfig(
      req.tenantContext!.restaurantId,
      configId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Delete('tax-configs/:configId')
  deleteTaxConfig(
    @Param('configId') configId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.deleteTaxConfig(
      req.tenantContext!.restaurantId,
      configId,
      user.userId,
      req.ip,
    );
  }

  @Get('settings')
  getSettings(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.getBillingSettings(
      req.tenantContext!.restaurantId,
    );
  }

  @Patch('settings')
  updateSettings(
    @Body() dto: UpdateBillingSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.billingService.updateBillingSettings(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Get('sessions')
  listSessions(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.listTableSessions(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
    );
  }

  @Get('payments')
  listPayments(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.listPayments(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
    );
  }

  @Get('bills')
  listBills(
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.listBills(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
    );
  }

  @Get('bills/:billId')
  getBillById(
    @Param('billId') billId: string,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.getBillById(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      billId,
    );
  }

  @Post('sessions/:sessionId/generate-bill')
  generateBill(
    @Param('sessionId') sessionId: string,
    @Body() dto: GenerateBillDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.generateBillForSession(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      sessionId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Post('bills/:billId/payments')
  recordPayment(
    @Param('billId') billId: string,
    @Body() dto: RecordBillPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.recordPayment(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      billId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Post('sessions/:sessionId/close')
  @HttpCode(HttpStatus.OK)
  closeSession(
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.billingService.closeTableSession(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      sessionId,
      user.userId,
      req.ip,
    );
  }
}
