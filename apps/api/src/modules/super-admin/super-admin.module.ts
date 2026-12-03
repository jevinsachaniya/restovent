import { Module } from '@nestjs/common';
import { SuperAdminRestaurantsController } from './super-admin-restaurants.controller.js';
import { SuperAdminRestaurantsService } from './super-admin-restaurants.service.js';

@Module({
  controllers: [SuperAdminRestaurantsController],
  providers: [SuperAdminRestaurantsService],
})
export class SuperAdminModule {}
