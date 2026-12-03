import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { QrSessionsService } from '../qr-sessions/qr-sessions.service.js';
import { CreatePublicOrderDto } from './dto/orders.dto.js';
import { OrdersService } from './orders.service.js';

@Public()
@Controller('public/orders')
export class PublicOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly qrSessionsService: QrSessionsService,
  ) {}

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post()
  async create(@Body() dto: CreatePublicOrderDto, @Req() req: Request) {
    const session = await this.qrSessionsService.validateSessionFromRequest(req);
    return this.ordersService.placeCustomerOrder(session, dto);
  }

  @Get()
  async listSessionOrders(@Req() req: Request) {
    const session = await this.qrSessionsService.validateSessionFromRequest(req);
    return this.ordersService.listCustomerSessionOrders(session);
  }

  @Get(':orderId')
  async getOrder(@Param('orderId') orderId: string, @Req() req: Request) {
    const session = await this.qrSessionsService.validateSessionFromRequest(req);
    return this.ordersService.getCustomerOrder(session, orderId);
  }
}
