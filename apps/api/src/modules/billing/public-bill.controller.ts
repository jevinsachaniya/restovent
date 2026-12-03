import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { BillingService } from './billing.service.js';
import { CustomerTestPayDto } from './dto/billing.dto.js';

@Public()
@Controller('public/bill')
export class PublicBillController {
  constructor(private readonly billingService: BillingService) {}

  @Get()
  getCustomerBill(@Req() req: Request) {
    return this.billingService.getCustomerBillFromRequest(req);
  }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('generate')
  generateOrSyncCustomerBill(@Req() req: Request) {
    return this.billingService.generateOrSyncCustomerBillFromRequest(req);
  }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('pay-test')
  payCustomerBillTest(@Req() req: Request, @Body() dto: CustomerTestPayDto) {
    return this.billingService.recordCustomerTestPaymentFromRequest(req, dto);
  }
}
