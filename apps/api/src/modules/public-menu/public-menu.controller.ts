import { Controller, Get, Param, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator.js';
import { PublicMenuService } from './public-menu.service.js';

@Public()
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller('public/restaurants/:restaurantSlug/menu')
export class PublicMenuController {
  constructor(private readonly service: PublicMenuService) {}

  @Get()
  getMenu(
    @Param('restaurantSlug') restaurantSlug: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.service.getMenu(restaurantSlug, branchId);
  }

  @Get('categories')
  getCategories(
    @Param('restaurantSlug') restaurantSlug: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.service.getCategories(restaurantSlug, branchId);
  }

  @Get('items/:itemId')
  getItem(
    @Param('restaurantSlug') restaurantSlug: string,
    @Param('itemId') itemId: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.service.getItem(restaurantSlug, itemId, branchId);
  }
}
