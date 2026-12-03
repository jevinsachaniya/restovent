import { Injectable, NotFoundException } from '@nestjs/common';
import { RestaurantStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class PublicMenuService {
  constructor(private readonly prisma: PrismaService) {}

  async getMenu(restaurantSlug: string, branchId?: string) {
    const restaurant = await this.findActiveRestaurant(restaurantSlug);

    const categories = await this.prisma.menuCategory.findMany({
      where: {
        restaurantId: restaurant.id,
        isActive: true,
        deletedAt: null,
        ...(branchId
          ? { OR: [{ branchId: null }, { branchId }] }
          : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        sortOrder: true,
        items: {
          where: {
            isActive: true,
            isAvailable: true,
            deletedAt: null,
            ...(branchId
              ? { OR: [{ branchId: null }, { branchId }] }
              : {}),
          },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            description: true,
            basePrice: true,
            imageUrl: true,
            isVeg: true,
            foodLabel: true,
            prepTimeMinutes: true,
            sortOrder: true,
            variants: {
              where: { isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                name: true,
                price: true,
                isDefault: true,
                sortOrder: true,
              },
            },
            addonGroups: {
              where: { isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                name: true,
                isRequired: true,
                minSelections: true,
                maxSelections: true,
                sortOrder: true,
                options: {
                  where: { isActive: true },
                  orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                  select: {
                    id: true,
                    name: true,
                    price: true,
                    sortOrder: true,
                  },
                },
              },
            },
            addons: {
              where: { isActive: true, groupId: null },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                name: true,
                price: true,
                sortOrder: true,
              },
            },
            ...(branchId
              ? {
                  availability: {
                    where: { branchId },
                    select: { isAvailable: true },
                  },
                }
              : {}),
          },
        },
      },
    });

    const filteredCategories = categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      sortOrder: cat.sortOrder,
      items: cat.items
        .filter((item) => {
          if (!branchId) return true;
          const avail = (
            item as { availability?: { isAvailable: boolean }[] }
          ).availability;
          if (!avail || avail.length === 0) return true;
          return avail[0].isAvailable;
        })
        .map((item) => {
          const { availability: _avail, ...safeItem } = item as typeof item & {
            availability?: unknown;
          };
          return safeItem;
        }),
    }));

    const { id: _id, ...publicRestaurant } = restaurant;
    return {
      restaurant: publicRestaurant,
      categories: filteredCategories,
    };
  }

  async getCategories(restaurantSlug: string, branchId?: string) {
    const restaurant = await this.findActiveRestaurant(restaurantSlug);

    return this.prisma.menuCategory.findMany({
      where: {
        restaurantId: restaurant.id,
        isActive: true,
        deletedAt: null,
        ...(branchId
          ? { OR: [{ branchId: null }, { branchId }] }
          : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        sortOrder: true,
      },
    });
  }

  async getItem(restaurantSlug: string, itemId: string, branchId?: string) {
    const restaurant = await this.findActiveRestaurant(restaurantSlug);

    const item = await this.prisma.menuItem.findFirst({
      where: {
        id: itemId,
        restaurantId: restaurant.id,
        isActive: true,
        isAvailable: true,
        deletedAt: null,
        category: {
          isActive: true,
          deletedAt: null,
        },
      },
      select: {
        id: true,
        categoryId: true,
        name: true,
        description: true,
        basePrice: true,
        imageUrl: true,
        isVeg: true,
        foodLabel: true,
        prepTimeMinutes: true,
        variants: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            price: true,
            isDefault: true,
            sortOrder: true,
          },
        },
        addonGroups: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            isRequired: true,
            minSelections: true,
            maxSelections: true,
            sortOrder: true,
            options: {
              where: { isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                name: true,
                price: true,
                sortOrder: true,
              },
            },
          },
        },
        addons: {
          where: { isActive: true, groupId: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            price: true,
            sortOrder: true,
          },
        },
        ...(branchId
          ? {
              availability: {
                where: { branchId },
                select: { isAvailable: true },
              },
            }
          : {}),
      },
    });

    if (!item) {
      throw new NotFoundException('Menu item not found');
    }

    if (branchId) {
      const avail = (item as { availability?: { isAvailable: boolean }[] })
        .availability;
      if (avail && avail.length > 0 && !avail[0].isAvailable) {
        throw new NotFoundException('Menu item is currently unavailable');
      }
    }

    const { availability: _avail, ...safeItem } = item as typeof item & {
      availability?: unknown;
    };
    return safeItem;
  }

  private async findActiveRestaurant(slug: string) {
    const restaurant = await this.prisma.restaurant.findFirst({
      where: {
        slug,
        status: RestaurantStatus.ACTIVE,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        city: true,
        isOpen: true,
      },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant menu not found');
    }

    return restaurant;
  }
}
