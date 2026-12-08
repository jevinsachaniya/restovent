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
import { TicketStatus } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { RoleName } from '../rbac/rbac.constants.js';
import {
  CreateSupportTicketDto,
  ReplySupportTicketDto,
  UpdateSupportTicketDto,
} from './dto/support-tickets.dto.js';
import { SupportTicketsService } from './support-tickets.service.js';

@Controller()
export class SupportTicketsController {
  constructor(private readonly service: SupportTicketsService) {}

  @Roles(RoleName.RESTAURANT_MANAGER)
  @RequireTenantScope()
  @Get('manager/tickets')
  listManagerTickets(
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.listForRestaurant(req.tenantContext!.restaurantId);
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @RequireTenantScope()
  @Post('manager/tickets')
  @HttpCode(HttpStatus.CREATED)
  createManagerTicket(
    @Body() dto: CreateSupportTicketDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.createTicket(
      req.tenantContext!.restaurantId,
      user.userId,
      dto,
      req.ip,
    );
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @RequireTenantScope()
  @Get('manager/tickets/:ticketId')
  getManagerTicket(
    @Param('ticketId') ticketId: string,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.getForRestaurant(
      req.tenantContext!.restaurantId,
      ticketId,
    );
  }

  @Roles(RoleName.RESTAURANT_MANAGER)
  @RequireTenantScope()
  @Post('manager/tickets/:ticketId/reply')
  @HttpCode(HttpStatus.OK)
  replyManagerTicket(
    @Param('ticketId') ticketId: string,
    @Body() dto: ReplySupportTicketDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.service.replyAsManager(
      req.tenantContext!.restaurantId,
      ticketId,
      user.userId,
      dto,
      req.ip,
    );
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Get('super-admin/tickets')
  listAdminTickets(@Query('status') status?: TicketStatus) {
    return this.service.listAllForAdmin(status);
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Get('super-admin/tickets/:ticketId')
  getAdminTicket(@Param('ticketId') ticketId: string) {
    return this.service.getForAdmin(ticketId);
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Patch('super-admin/tickets/:ticketId')
  updateAdminTicket(
    @Param('ticketId') ticketId: string,
    @Body() dto: UpdateSupportTicketDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.updateOrReplyAsAdmin(
      ticketId,
      user.userId,
      dto,
      req.ip,
    );
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Post('super-admin/tickets/:ticketId/reply')
  @HttpCode(HttpStatus.OK)
  replyAdminTicket(
    @Param('ticketId') ticketId: string,
    @Body() dto: ReplySupportTicketDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.service.updateOrReplyAsAdmin(
      ticketId,
      user.userId,
      dto,
      req.ip,
    );
  }
}
