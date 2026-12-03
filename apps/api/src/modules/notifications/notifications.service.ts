import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createNotification(input: {
    restaurantId: string;
    type: string;
    title: string;
    body: string;
    idempotencyKey?: string;
  }) {
    try {
      return await this.prisma.notification.create({
        data: {
          restaurantId: input.restaurantId,
          type: input.type,
          title: input.title.slice(0, 150),
          body: input.body,
          idempotencyKey: input.idempotencyKey ?? null,
        },
      });
    } catch {
      // Ignore duplicate idempotencyKey errors so notification writes never block order transitions
      return null;
    }
  }

  async listByPortal(
    restaurantId: string,
    portal: 'manager' | 'kitchen',
  ) {
    const typeFilter =
      portal === 'kitchen'
        ? { equals: 'KITCHEN_ORDER_ACCEPTED' }
        : { not: { startsWith: 'KITCHEN_' } };

    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          restaurantId,
          type: typeFilter,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({
        where: {
          restaurantId,
          type: typeFilter,
          isRead: false,
        },
      }),
    ]);

    return { items, unreadCount };
  }

  async markRead(restaurantId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, restaurantId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { success: true };
  }

  async markAllRead(restaurantId: string, portal: 'manager' | 'kitchen') {
    const typeFilter =
      portal === 'kitchen'
        ? { equals: 'KITCHEN_ORDER_ACCEPTED' }
        : { not: { startsWith: 'KITCHEN_' } };

    await this.prisma.notification.updateMany({
      where: {
        restaurantId,
        type: typeFilter,
        isRead: false,
      },
      data: { isRead: true, readAt: new Date() },
    });
    return { success: true };
  }
}
