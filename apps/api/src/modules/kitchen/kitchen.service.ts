import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { StartPreparationDto, UpdateEtaDto } from './dto/kitchen.dto.js';

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async getQueue(restaurantId: string, branchId: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId,
        branchId,
        status: {
          in: [OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY],
        },
      },
      orderBy: [{ acceptedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        table: { select: { id: true, tableNumber: true, name: true } },
        tableSession: {
          select: { id: true, groupCode: true, guestCount: true },
        },
        items: {
          include: {
            addons: true,
            menuItem: { select: { prepTimeMinutes: true } },
          },
        },
      },
    });

    return orders.map((order) => {
      const itemPrepEstimates = order.items
        .map((i) => i.menuItem?.prepTimeMinutes ?? 0)
        .filter((m) => m > 0);
      const suggestedPrepMinutes =
        itemPrepEstimates.length > 0 ? Math.max(...itemPrepEstimates) : null;

      const estimatedCompletionAt =
        order.preparingAt && order.estimatedPrepMinutes
          ? new Date(
              order.preparingAt.getTime() +
                order.estimatedPrepMinutes * 60 * 1000,
            ).toISOString()
          : null;

      return {
        ...order,
        suggestedPrepMinutes,
        estimatedCompletionAt,
      };
    });
  }

  async startPreparation(
    restaurantId: string,
    branchId: string,
    orderId: string,
    dto: StartPreparationDto,
    actorUserId: string,
  ) {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id: orderId, restaurantId, branchId },
        include: {
          items: { include: { menuItem: { select: { prepTimeMinutes: true } } } },
        },
      });

      if (!existing) {
        throw new NotFoundException('Order not found for this branch');
      }

      const itemEstimates = existing.items
        .map((i) => i.menuItem?.prepTimeMinutes ?? 0)
        .filter((m) => m > 0);
      const suggestedPrep =
        itemEstimates.length > 0 ? Math.max(...itemEstimates) : null;
      const etaMinutes = dto.estimatedPrepMinutes ?? suggestedPrep ?? null;

      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          branchId,
          status: OrderStatus.ACCEPTED,
        },
        data: {
          status: OrderStatus.PREPARING,
          preparingAt: now,
          estimatedPrepMinutes: etaMinutes,
        },
      });

      if (result.count === 0) {
        throw new ConflictException(
          `Order cannot start preparation from status ${existing.status}`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.ACCEPTED,
          toStatus: OrderStatus.PREPARING,
          changedById: actorUserId,
          notes: etaMinutes
            ? `Preparation started (ETA: ${etaMinutes} mins)`
            : 'Preparation started',
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          table: { select: { id: true, tableNumber: true, name: true } },
          items: { include: { addons: true } },
        },
      });
    });

    const estimatedCompletionAt =
      updated.preparingAt && updated.estimatedPrepMinutes
        ? new Date(
            updated.preparingAt.getTime() +
              updated.estimatedPrepMinutes * 60 * 1000,
          ).toISOString()
        : null;

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        tableNumber: updated.table.tableNumber,
        status: updated.status,
        estimatedPrepMinutes: updated.estimatedPrepMinutes,
        estimatedCompletionAt,
      },
      branchId,
    );

    void this.notifications.createNotification({
      restaurantId,
      type: 'ORDER_PREPARING',
      title: `Preparing · Table ${updated.table.tableNumber}`,
      body: `Kitchen started preparing Order ${updated.orderNumber} (ETA ${updated.estimatedPrepMinutes ?? 15} mins)`,
      idempotencyKey: `notif-mgr-prep-${updated.id}`,
    });

    return {
      ...updated,
      estimatedCompletionAt,
    };
  }

  async updateEta(
    restaurantId: string,
    branchId: string,
    orderId: string,
    dto: UpdateEtaDto,
    actorUserId: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          branchId,
          status: OrderStatus.PREPARING,
        },
        data: {
          estimatedPrepMinutes: dto.estimatedPrepMinutes,
        },
      });

      if (result.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, restaurantId, branchId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException('Order not found for this branch');
        }
        throw new ConflictException(
          `ETA can only be updated while PREPARING (current status: ${existing.status})`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.PREPARING,
          toStatus: OrderStatus.PREPARING,
          changedById: actorUserId,
          notes: `ETA updated to ${dto.estimatedPrepMinutes} minutes`,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          table: { select: { id: true, tableNumber: true, name: true } },
          items: { include: { addons: true } },
        },
      });
    });

    const estimatedCompletionAt =
      updated.preparingAt && updated.estimatedPrepMinutes
        ? new Date(
            updated.preparingAt.getTime() +
              updated.estimatedPrepMinutes * 60 * 1000,
          ).toISOString()
        : null;

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        tableNumber: updated.table.tableNumber,
        status: updated.status,
        estimatedPrepMinutes: updated.estimatedPrepMinutes,
        estimatedCompletionAt,
      },
      branchId,
    );

    return {
      ...updated,
      estimatedCompletionAt,
    };
  }

  async markReady(
    restaurantId: string,
    branchId: string,
    orderId: string,
    actorUserId: string,
  ) {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          branchId,
          status: OrderStatus.PREPARING,
        },
        data: {
          status: OrderStatus.READY,
          readyAt: now,
        },
      });

      if (result.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, restaurantId, branchId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException('Order not found for this branch');
        }
        throw new ConflictException(
          `Only PREPARING orders can be marked READY (current status: ${existing.status})`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.PREPARING,
          toStatus: OrderStatus.READY,
          changedById: actorUserId,
          notes: 'Order marked READY by kitchen',
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          table: { select: { id: true, tableNumber: true, name: true } },
          items: { include: { addons: true } },
        },
      });
    });

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        tableNumber: updated.table.tableNumber,
        status: updated.status,
        readyAt: now.toISOString(),
      },
      branchId,
    );

    void this.notifications.createNotification({
      restaurantId,
      type: 'ORDER_READY_TO_SERVE',
      title: `Ready to Serve · Table ${updated.table.tableNumber}`,
      body: `Order ${updated.orderNumber} for Table ${updated.table.tableNumber} is ready to serve!`,
      idempotencyKey: `notif-mgr-ready-${updated.id}`,
    });

    return updated;
  }
}
