import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import {
  CreateAddonGroupDto,
  CreateAddonOptionDto,
  CreateMenuItemDto,
  CreateVariantDto,
  ListMenuItemsQueryDto,
  ToggleItemAvailabilityDto,
  UpdateAddonGroupDto,
  UpdateAddonOptionDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
} from './dto/menu.dto.js';

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async listItems(restaurantId: string, query: ListMenuItemsQueryDto) {
    const search = query.search?.trim();
    const isAvailableFilter =
      query.isAvailable === 'true'
        ? true
        : query.isAvailable === 'false'
          ? false
          : undefined;

    return this.prisma.menuItem.findMany({
      where: {
        restaurantId,
        deletedAt: null,
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(isAvailableFilter !== undefined
          ? { isAvailable: isAvailableFilter }
          : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { nameGu: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        category: { select: { id: true, name: true, isActive: true } },
        variants: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        addonGroups: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
          },
        },
        addons: {
          where: { groupId: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        availability: {
          include: { branch: { select: { id: true, name: true, code: true } } },
        },
      },
    });
  }

  async getItemById(restaurantId: string, itemId: string) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId, deletedAt: null },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
        variants: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        addonGroups: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
          },
        },
        addons: {
          where: { groupId: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        availability: {
          include: { branch: { select: { id: true, name: true, code: true } } },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Menu item not found');
    }

    return item;
  }

  async createItem(
    restaurantId: string,
    dto: CreateMenuItemDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertCategoryBelongsToRestaurant(restaurantId, dto.categoryId);

    if (dto.branchId) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
    }

    if (dto.imageKey) {
      this.assertImageKeyBelongsToRestaurant(restaurantId, dto.imageKey);
    }

    const basePrice = this.toDecimal(dto.basePrice);

    const item = await this.prisma.menuItem.create({
      data: {
        restaurantId,
        branchId: dto.branchId ?? null,
        categoryId: dto.categoryId,
        name: dto.name.trim(),
        nameGu: dto.nameGu?.trim() || null,
        description: dto.description?.trim() ?? null,
        basePrice,
        imageUrl: dto.imageUrl?.trim() ?? null,
        imageKey: dto.imageKey?.trim() ?? null,
        isVeg: dto.isVeg ?? true,
        foodLabel: dto.foodLabel ?? (dto.isVeg === false ? 'NON_VEG' : 'VEG'),
        prepTimeMinutes: dto.prepTimeMinutes ?? null,
        isAvailable: dto.isAvailable ?? true,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'MENU_ITEM_CREATED',
      entityType: 'MenuItem',
      entityId: item.id,
      afterState: {
        name: item.name,
        categoryId: item.categoryId,
        basePrice: item.basePrice.toString(),
        isAvailable: item.isAvailable,
      },
      ipAddress,
    });

    return this.getItemById(restaurantId, item.id);
  }

  async updateItem(
    restaurantId: string,
    itemId: string,
    dto: UpdateMenuItemDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    if (dto.categoryId) {
      await this.assertCategoryBelongsToRestaurant(restaurantId, dto.categoryId);
    }

    if (dto.imageKey) {
      this.assertImageKeyBelongsToRestaurant(restaurantId, dto.imageKey);
    }

    const updated = await this.prisma.menuItem.update({
      where: { id: itemId },
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.nameGu !== undefined
          ? { nameGu: dto.nameGu.trim() || null }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() }
          : {}),
        ...(dto.basePrice !== undefined
          ? { basePrice: this.toDecimal(dto.basePrice) }
          : {}),
        ...(dto.isVeg !== undefined ? { isVeg: dto.isVeg } : {}),
        ...(dto.foodLabel !== undefined ? { foodLabel: dto.foodLabel } : {}),
        ...(dto.prepTimeMinutes !== undefined
          ? { prepTimeMinutes: dto.prepTimeMinutes }
          : {}),
        ...(dto.imageUrl !== undefined
          ? { imageUrl: dto.imageUrl.trim() || null }
          : {}),
        ...(dto.imageKey !== undefined
          ? { imageKey: dto.imageKey.trim() }
          : {}),
        ...(dto.isAvailable !== undefined
          ? { isAvailable: dto.isAvailable }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    const priceChanged =
      dto.basePrice !== undefined &&
      !existing.basePrice.equals(updated.basePrice);

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: priceChanged ? 'MENU_ITEM_PRICE_UPDATED' : 'MENU_ITEM_UPDATED',
      entityType: 'MenuItem',
      entityId: itemId,
      beforeState: {
        name: existing.name,
        basePrice: existing.basePrice.toString(),
        isAvailable: existing.isAvailable,
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        basePrice: updated.basePrice.toString(),
        isAvailable: updated.isAvailable,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return this.getItemById(restaurantId, itemId);
  }

  async toggleAvailability(
    restaurantId: string,
    itemId: string,
    dto: ToggleItemAvailabilityDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    if (dto.branchId) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
      await this.prisma.itemAvailability.upsert({
        where: {
          menuItemId_branchId: {
            menuItemId: itemId,
            branchId: dto.branchId,
          },
        },
        update: {
          isAvailable: dto.isAvailable,
          reason: dto.reason?.trim() ?? null,
          updatedById: actorUserId,
        },
        create: {
          menuItemId: itemId,
          branchId: dto.branchId,
          isAvailable: dto.isAvailable,
          reason: dto.reason?.trim() ?? null,
          updatedById: actorUserId,
        },
      });
    } else {
      await this.prisma.menuItem.update({
        where: { id: itemId },
        data: { isAvailable: dto.isAvailable },
      });
    }

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'MENU_ITEM_AVAILABILITY_UPDATED',
      entityType: 'MenuItem',
      entityId: itemId,
      reason: dto.reason?.trim() ?? null,
      beforeState: { isAvailable: existing.isAvailable },
      afterState: {
        isAvailable: dto.isAvailable,
        branchId: dto.branchId ?? null,
      },
      ipAddress,
    });

    return this.getItemById(restaurantId, itemId);
  }

  async softDeleteItem(
    restaurantId: string,
    itemId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    const now = new Date();
    await this.prisma.menuItem.update({
      where: { id: itemId },
      data: {
        deletedAt: now,
        isActive: false,
        isAvailable: false,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'MENU_ITEM_DELETED',
      entityType: 'MenuItem',
      entityId: itemId,
      beforeState: { name: existing.name, isActive: existing.isActive },
      afterState: { deletedAt: now.toISOString(), isActive: false },
      ipAddress,
    });

    return { success: true };
  }

  // ==========================================
  // VARIANTS (Final Item Price Model)
  // ==========================================

  async createVariant(
    restaurantId: string,
    itemId: string,
    dto: CreateVariantDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);

    const variant = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.itemVariant.updateMany({
          where: { menuItemId: itemId },
          data: { isDefault: false },
        });
      }

      return tx.itemVariant.create({
        data: {
          menuItemId: itemId,
          name: dto.name.trim(),
          price: this.toDecimal(dto.price),
          isDefault: dto.isDefault ?? false,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ITEM_VARIANT_CREATED',
      entityType: 'ItemVariant',
      entityId: variant.id,
      afterState: {
        menuItemId: itemId,
        name: variant.name,
        price: variant.price.toString(),
      },
      ipAddress,
    });

    return variant;
  }

  async updateVariant(
    restaurantId: string,
    itemId: string,
    variantId: string,
    dto: UpdateVariantDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemVariant.findFirst({
      where: { id: variantId, menuItemId: itemId },
    });
    if (!existing) {
      throw new NotFoundException('Variant not found for this menu item');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.itemVariant.updateMany({
          where: { menuItemId: itemId, id: { not: variantId } },
          data: { isDefault: false },
        });
      }

      return tx.itemVariant.update({
        where: { id: variantId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.price !== undefined
            ? { price: this.toDecimal(dto.price) }
            : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ITEM_VARIANT_UPDATED',
      entityType: 'ItemVariant',
      entityId: variantId,
      beforeState: {
        name: existing.name,
        price: existing.price.toString(),
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        price: updated.price.toString(),
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async deleteVariant(
    restaurantId: string,
    itemId: string,
    variantId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemVariant.findFirst({
      where: { id: variantId, menuItemId: itemId },
    });
    if (!existing) {
      throw new NotFoundException('Variant not found for this menu item');
    }

    await this.prisma.itemVariant.delete({ where: { id: variantId } });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ITEM_VARIANT_DELETED',
      entityType: 'ItemVariant',
      entityId: variantId,
      beforeState: { name: existing.name, price: existing.price.toString() },
      ipAddress,
    });

    return { success: true };
  }

  // ==========================================
  // ADD-ON GROUPS & OPTIONS
  // ==========================================

  async createAddonGroup(
    restaurantId: string,
    itemId: string,
    dto: CreateAddonGroupDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);

    const isRequired = dto.isRequired ?? false;
    const minSelections = dto.minSelections ?? (isRequired ? 1 : 0);
    const maxSelections = dto.maxSelections ?? 1;
    this.validateGroupSelectionRules(isRequired, minSelections, maxSelections);

    const group = await this.prisma.itemAddonGroup.create({
      data: {
        restaurantId,
        menuItemId: itemId,
        name: dto.name.trim(),
        isRequired,
        minSelections,
        maxSelections,
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
      include: { options: true },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_GROUP_CREATED',
      entityType: 'ItemAddonGroup',
      entityId: group.id,
      afterState: {
        menuItemId: itemId,
        name: group.name,
        isRequired: group.isRequired,
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
      },
      ipAddress,
    });

    return group;
  }

  async updateAddonGroup(
    restaurantId: string,
    itemId: string,
    groupId: string,
    dto: UpdateAddonGroupDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemAddonGroup.findFirst({
      where: { id: groupId, menuItemId: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Add-on group not found');
    }

    const isRequired = dto.isRequired ?? existing.isRequired;
    const minSelections = dto.minSelections ?? existing.minSelections;
    const maxSelections = dto.maxSelections ?? existing.maxSelections;
    this.validateGroupSelectionRules(isRequired, minSelections, maxSelections);

    const updated = await this.prisma.itemAddonGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        isRequired,
        minSelections,
        maxSelections,
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: { options: true },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_GROUP_UPDATED',
      entityType: 'ItemAddonGroup',
      entityId: groupId,
      beforeState: {
        name: existing.name,
        minSelections: existing.minSelections,
        maxSelections: existing.maxSelections,
      },
      afterState: {
        name: updated.name,
        minSelections: updated.minSelections,
        maxSelections: updated.maxSelections,
      },
      ipAddress,
    });

    return updated;
  }

  async deleteAddonGroup(
    restaurantId: string,
    itemId: string,
    groupId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemAddonGroup.findFirst({
      where: { id: groupId, menuItemId: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Add-on group not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.itemAddon.deleteMany({ where: { groupId } });
      await tx.itemAddonGroup.delete({ where: { id: groupId } });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_GROUP_DELETED',
      entityType: 'ItemAddonGroup',
      entityId: groupId,
      beforeState: { name: existing.name },
      ipAddress,
    });

    return { success: true };
  }

  async createAddonOption(
    restaurantId: string,
    itemId: string,
    dto: CreateAddonOptionDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);

    if (dto.groupId) {
      await this.assertGroupBelongsToItemAndRestaurant(
        restaurantId,
        itemId,
        dto.groupId,
      );
    }

    const addon = await this.prisma.itemAddon.create({
      data: {
        menuItemId: itemId,
        groupId: dto.groupId ?? null,
        name: dto.name.trim(),
        price: this.toDecimal(dto.price),
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_OPTION_CREATED',
      entityType: 'ItemAddon',
      entityId: addon.id,
      afterState: {
        menuItemId: itemId,
        groupId: addon.groupId,
        name: addon.name,
        price: addon.price.toString(),
      },
      ipAddress,
    });

    return addon;
  }

  async updateAddonOption(
    restaurantId: string,
    itemId: string,
    addonId: string,
    dto: UpdateAddonOptionDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemAddon.findFirst({
      where: { id: addonId, menuItemId: itemId },
    });
    if (!existing) {
      throw new NotFoundException('Add-on option not found for this item');
    }

    if (dto.groupId) {
      await this.assertGroupBelongsToItemAndRestaurant(
        restaurantId,
        itemId,
        dto.groupId,
      );
    }

    const updated = await this.prisma.itemAddon.update({
      where: { id: addonId },
      data: {
        ...(dto.groupId !== undefined ? { groupId: dto.groupId } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.price !== undefined
          ? { price: this.toDecimal(dto.price) }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_OPTION_UPDATED',
      entityType: 'ItemAddon',
      entityId: addonId,
      beforeState: {
        name: existing.name,
        price: existing.price.toString(),
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        price: updated.price.toString(),
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async deleteAddonOption(
    restaurantId: string,
    itemId: string,
    addonId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    await this.assertItemBelongsToRestaurant(restaurantId, itemId);
    const existing = await this.prisma.itemAddon.findFirst({
      where: { id: addonId, menuItemId: itemId },
    });
    if (!existing) {
      throw new NotFoundException('Add-on option not found for this item');
    }

    await this.prisma.itemAddon.delete({ where: { id: addonId } });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ADDON_OPTION_DELETED',
      entityType: 'ItemAddon',
      entityId: addonId,
      beforeState: { name: existing.name, price: existing.price.toString() },
      ipAddress,
    });

    return { success: true };
  }

  // ==========================================
  // HELPERS
  // ==========================================

  private toDecimal(value: number): Prisma.Decimal {
    return new Prisma.Decimal(value.toFixed(2));
  }

  private validateGroupSelectionRules(
    isRequired: boolean,
    minSelections: number,
    maxSelections: number,
  ): void {
    if (minSelections < 0 || maxSelections < 1) {
      throw new BadRequestException(
        'minSelections must be >= 0 and maxSelections must be >= 1',
      );
    }
    if (minSelections > maxSelections) {
      throw new BadRequestException(
        'minSelections cannot be greater than maxSelections',
      );
    }
    if (isRequired && minSelections < 1) {
      throw new BadRequestException(
        'Required add-on group must have minSelections >= 1',
      );
    }
  }

  private async assertCategoryBelongsToRestaurant(
    restaurantId: string,
    categoryId: string,
  ): Promise<void> {
    const category = await this.prisma.menuCategory.findFirst({
      where: { id: categoryId, restaurantId, deletedAt: null },
      select: { id: true },
    });
    if (!category) {
      throw new ForbiddenException(
        'Category does not exist or does not belong to your restaurant',
      );
    }
  }

  private async assertBranchBelongsToRestaurant(
    restaurantId: string,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { restaurantId: true },
    });
    if (!branch || branch.restaurantId !== restaurantId) {
      throw new ForbiddenException('Branch does not belong to your restaurant');
    }
  }

  private async assertItemBelongsToRestaurant(
    restaurantId: string,
    itemId: string,
  ): Promise<void> {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId, deletedAt: null },
      select: { id: true },
    });
    if (!item) {
      throw new ForbiddenException(
        'Menu item does not exist or does not belong to your restaurant',
      );
    }
  }

  private async assertGroupBelongsToItemAndRestaurant(
    restaurantId: string,
    itemId: string,
    groupId: string,
  ): Promise<void> {
    const group = await this.prisma.itemAddonGroup.findFirst({
      where: { id: groupId, menuItemId: itemId, restaurantId },
      select: { id: true },
    });
    if (!group) {
      throw new ForbiddenException(
        'Add-on group does not belong to this menu item or restaurant',
      );
    }
  }

  private assertImageKeyBelongsToRestaurant(
    restaurantId: string,
    imageKey: string,
  ): void {
    const prefix = `restaurants/${restaurantId}/`;
    if (!imageKey.startsWith(prefix)) {
      throw new ForbiddenException(
        'Image object key does not belong to your restaurant',
      );
    }
  }
}
