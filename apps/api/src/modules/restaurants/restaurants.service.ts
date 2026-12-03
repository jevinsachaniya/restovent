import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { UpdateRestaurantProfileDto } from './dto/update-restaurant-profile.dto.js';

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async getProfile(restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: {
        id: true,
        name: true,
        slug: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        state: true,
        status: true,
        isOpen: true,
        openingHours: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return restaurant;
  }

  async updateProfile(
    restaurantId: string,
    dto: UpdateRestaurantProfileDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    const updated = await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.email !== undefined
          ? { email: dto.email.trim().toLowerCase() }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
        ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
        ...(dto.isOpen !== undefined ? { isOpen: dto.isOpen } : {}),
        ...(dto.openingHours !== undefined
          ? { openingHours: dto.openingHours as Prisma.InputJsonValue }
          : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        state: true,
        status: true,
        isOpen: true,
        openingHours: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'RESTAURANT_PROFILE_UPDATED',
      entityType: 'Restaurant',
      entityId: restaurantId,
      beforeState: {
        name: existing.name,
        email: existing.email,
        phone: existing.phone,
        address: existing.address,
        city: existing.city,
        state: existing.state,
        isOpen: existing.isOpen,
      },
      afterState: {
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        address: updated.address,
        city: updated.city,
        state: updated.state,
        isOpen: updated.isOpen,
      },
      ipAddress,
    });

    return updated;
  }
}
