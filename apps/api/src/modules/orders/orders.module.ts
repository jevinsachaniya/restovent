import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { ManagerOrdersController } from './manager-orders.controller.js';
import { OrdersService } from './orders.service.js';
import { PublicOrdersController } from './public-orders.controller.js';

@Module({
  imports: [BillingModule],
  controllers: [PublicOrdersController, ManagerOrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
