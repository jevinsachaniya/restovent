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
import { CreateTableDto, UpdateTableDto } from './dto/tables.dto.js';
import { TablesService } from './tables.service.js';

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.TABLES_MANAGE)
@RequireTenantScope()
@Controller('manager/tables')
export class TablesController {
  constructor(private readonly service: TablesService) {}

  @Get()
  list(@Req() req: Request & { tenantContext?: { restaurantId: string } }) {
    return this.service.list(req.tenantContext!.restaurantId);
  }

  @Post()
  create(
    @Body() dto: CreateTableDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.create(
      req.tenantContext!.restaurantId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Patch(':tableId')
  update(
    @Param('tableId') tableId: string,
    @Body() dto: UpdateTableDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      tableId,
      dto,
      user.userId,
      req.ip,
    );
  }

  @Post(':tableId/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('tableId') tableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      tableId,
      { isActive: true },
      user.userId,
      req.ip,
    );
  }

  @Post(':tableId/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Param('tableId') tableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.update(
      req.tenantContext!.restaurantId,
      tableId,
      { isActive: false },
      user.userId,
      req.ip,
    );
  }

  @Get(':tableId/qr')
  getQr(
    @Param('tableId') tableId: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.getQr(req.tenantContext!.restaurantId, tableId);
  }

  @Post(':tableId/qr/regenerate')
  @HttpCode(HttpStatus.OK)
  regenerateQr(
    @Param('tableId') tableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.regenerateQr(
      req.tenantContext!.restaurantId,
      tableId,
      user.userId,
      req.ip,
    );
  }

  @Post(':tableId/qr/revoke')
  @HttpCode(HttpStatus.OK)
  revokeQr(
    @Param('tableId') tableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.revokeQr(
      req.tenantContext!.restaurantId,
      tableId,
      user.userId,
      req.ip,
    );
  }

  @Get(':tableId/sessions')
  getTableSessions(
    @Param('tableId') tableId: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.getTableSessions(
      req.tenantContext!.restaurantId,
      tableId,
    );
  }

  @Post(':tableId/sessions/:sessionId/invitations/revoke')
  @HttpCode(HttpStatus.OK)
  revokeSessionInvitations(
    @Param('tableId') tableId: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.revokeSessionInvitations(
      req.tenantContext!.restaurantId,
      tableId,
      sessionId,
      user.userId,
      req.ip,
    );
  }

  @Post(':tableId/session/close')
  @HttpCode(HttpStatus.OK)
  closeSession(
    @Param('tableId') tableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.closeActiveSession(
      req.tenantContext!.restaurantId,
      tableId,
      user.userId,
      req.ip,
    );
  }
}
