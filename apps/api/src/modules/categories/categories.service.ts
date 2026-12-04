import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/categories.dto.js';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async list(restaurantId: string) {
    return this.prisma.menuCategory.findMany({
      where: { restaurantId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        items: {
          where: { deletedAt: null, imageUrl: { not: null } },
          select: { id: true, name: true, imageUrl: true },
          take: 3,
        },
        _count: {
          select: {
            items: { where: { deletedAt: null } },
          },
        },
      },
    });
  }

  async create(
    restaurantId: string,
    dto: CreateCategoryDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const normalizedName = dto.name.trim();

    if (dto.branchId) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
    }

    const duplicate = await this.prisma.menuCategory.findFirst({
      where: {
        restaurantId,
        deletedAt: null,
        name: normalizedName,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        `Category "${normalizedName}" already exists`,
      );
    }

    const category = await this.prisma.menuCategory.create({
      data: {
        restaurantId,
        branchId: dto.branchId ?? null,
        name: normalizedName,
        description: dto.description?.trim() ?? null,
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'CATEGORY_CREATED',
      entityType: 'MenuCategory',
      entityId: category.id,
      afterState: {
        name: category.name,
        sortOrder: category.sortOrder,
        isActive: category.isActive,
      },
      ipAddress,
    });

    return category;
  }

  async update(
    restaurantId: string,
    categoryId: string,
    dto: UpdateCategoryDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.menuCategory.findFirst({
      where: { id: categoryId, restaurantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    if (dto.branchId !== undefined && dto.branchId !== null) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
    }

    const nextName = dto.name?.trim();
    if (nextName && nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await this.prisma.menuCategory.findFirst({
        where: {
          restaurantId,
          deletedAt: null,
          name: nextName,
          id: { not: categoryId },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(`Category "${nextName}" already exists`);
      }
    }

    const updated = await this.prisma.menuCategory.update({
      where: { id: categoryId },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() }
          : {}),
        ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'CATEGORY_UPDATED',
      entityType: 'MenuCategory',
      entityId: categoryId,
      beforeState: {
        name: existing.name,
        sortOrder: existing.sortOrder,
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        sortOrder: updated.sortOrder,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async reorder(
    restaurantId: string,
    orderedIds: string[],
    actorUserId: string,
    ipAddress?: string,
  ) {
    const categories = await this.prisma.menuCategory.findMany({
      where: { id: { in: orderedIds }, restaurantId, deletedAt: null },
      select: { id: true },
    });

    if (categories.length !== orderedIds.length) {
      throw new BadRequestException(
        'One or more category IDs are invalid for this restaurant',
      );
    }

    await this.prisma.$transaction(
      orderedIds.map((id, idx) =>
        this.prisma.menuCategory.update({
          where: { id },
          data: { sortOrder: idx },
        }),
      ),
    );

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'CATEGORIES_REORDERED',
      entityType: 'MenuCategory',
      afterState: { orderedIds },
      ipAddress,
    });

    return this.list(restaurantId);
  }

  async softDelete(
    restaurantId: string,
    categoryId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.menuCategory.findFirst({
      where: { id: categoryId, restaurantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    const now = new Date();
    await this.prisma.menuCategory.update({
      where: { id: categoryId },
      data: {
        deletedAt: now,
        isActive: false,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'CATEGORY_DELETED',
      entityType: 'MenuCategory',
      entityId: categoryId,
      beforeState: { name: existing.name, isActive: existing.isActive },
      afterState: { deletedAt: now.toISOString(), isActive: false },
      ipAddress,
    });

    return { success: true };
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
}
