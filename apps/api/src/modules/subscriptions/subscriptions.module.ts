import { Global, Module } from '@nestjs/common';
import { ManagerSubscriptionController } from './manager-subscription.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { SuperAdminSubscriptionsController } from './super-admin-subscriptions.controller.js';

@Global()
@Module({
  controllers: [
    SuperAdminSubscriptionsController,
    ManagerSubscriptionController,
  ],
  providers: [SubscriptionsService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
