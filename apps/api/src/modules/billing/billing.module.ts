import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { PublicBillController } from './public-bill.controller.js';

@Module({
  controllers: [BillingController, PublicBillController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
