import { Controller, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { ReportsService } from './reports.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.REPORTS_READ)
@RequireTenantScope()
@Controller('manager/reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  getSummary(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('branchId') _branchId: string | undefined,
    @Req()
    req: Request & {
      tenantContext?: { restaurantId: string; branchId: string | null };
    },
  ) {
    return this.reportsService.getSalesSummary(
      req.tenantContext!.restaurantId,
      req.tenantContext?.branchId ?? null,
      from,
      to,
    );
  }
}
