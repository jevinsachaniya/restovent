import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { BillingService } from '../billing/billing.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ValidatedTableSession } from '../qr-sessions/qr-sessions.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { CreatePublicOrderDto } from './dto/orders.dto.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
    private readonly billingService: BillingService,
    private readonly notifications: NotificationsService,
  ) {}

  async placeCustomerOrder(
    session: ValidatedTableSession,
    dto: CreatePublicOrderDto,
  ) {
    const existingByKey = await this.prisma.order.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: {
        items: { include: { addons: true } },
        table: { select: { tableNumber: true, name: true } },
      },
    });

    if (existingByKey) {
      if (existingByKey.tableSessionId === session.sessionId) {
        return existingByKey;
      }
      throw new ConflictException('Idempotency key already used');
    }

    const menuItemIds = Array.from(
      new Set(dto.items.map((item) => item.menuItemId)),
    );

    const dbItems = await this.prisma.menuItem.findMany({
      where: {
        id: { in: menuItemIds },
        restaurantId: session.restaurantId,
        deletedAt: null,
        isActive: true,
        isAvailable: true,
        category: {
          isActive: true,
          deletedAt: null,
        },
        OR: [{ branchId: null }, { branchId: session.branchId }],
      },
      include: {
        variants: { where: { isActive: true } },
        addonGroups: {
          where: { isActive: true },
          include: { options: { where: { isActive: true } } },
        },
        addons: { where: { isActive: true } },
        availability: { where: { branchId: session.branchId } },
      },
    });

    const itemMap = new Map(dbItems.map((i) => [i.id, i]));
    let subtotal = new Prisma.Decimal(0);

    const preparedLines: {
      menuItemId: string;
      itemNameSnapshot: string;
      variantNameSnapshot: string | null;
      unitPriceSnapshot: Prisma.Decimal;
      quantity: number;
      lineTotal: Prisma.Decimal;
      specialInstructions: string | null;
      addons: { addonNameSnapshot: string; unitPriceSnapshot: Prisma.Decimal }[];
    }[] = [];

    for (const reqItem of dto.items) {
      const dbItem = itemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        throw new BadRequestException(
          `Menu item ${reqItem.menuItemId} is unavailable or invalid`,
        );
      }

      if (
        dbItem.availability.length > 0 &&
        !dbItem.availability[0].isAvailable
      ) {
        throw new BadRequestException(
          `"${dbItem.name}" is currently unavailable at this branch`,
        );
      }

      let baseUnitPrice = dbItem.basePrice;
      let variantNameSnapshot: string | null = null;

      if (reqItem.variantId) {
        const variant = dbItem.variants.find((v) => v.id === reqItem.variantId);
        if (!variant) {
          throw new BadRequestException(
            `Invalid variant for "${dbItem.name}"`,
          );
        }
        baseUnitPrice = variant.price;
        variantNameSnapshot = variant.name;
      }

      const uniqueAddonIds = Array.from(new Set(reqItem.addonIds ?? []));
      const itemAddonMap = new Map(dbItem.addons.map((a) => [a.id, a]));
      const selectedAddons: {
        id: string;
        groupId: string | null;
        name: string;
        price: Prisma.Decimal;
      }[] = [];

      for (const addonId of uniqueAddonIds) {
        const addon = itemAddonMap.get(addonId);
        if (!addon) {
          throw new BadRequestException(
            `Invalid add-on ${addonId} for "${dbItem.name}"`,
          );
        }
        selectedAddons.push(addon);
      }

      // Enforce add-on group selection limits
      for (const group of dbItem.addonGroups) {
        const countInGroup = selectedAddons.filter(
          (a) => a.groupId === group.id,
        ).length;
        if (countInGroup < group.minSelections) {
          throw new BadRequestException(
            `"${dbItem.name}" requires at least ${group.minSelections} selection(s) for "${group.name}"`,
          );
        }
        if (countInGroup > group.maxSelections) {
          throw new BadRequestException(
            `"${dbItem.name}" allows at most ${group.maxSelections} selection(s) for "${group.name}"`,
          );
        }
      }

      let addonsUnitSum = new Prisma.Decimal(0);
      for (const addon of selectedAddons) {
        addonsUnitSum = addonsUnitSum.add(addon.price);
      }

      const unitPriceWithAddons = baseUnitPrice.add(addonsUnitSum);
      const lineTotal = unitPriceWithAddons.mul(reqItem.quantity);
      subtotal = subtotal.add(lineTotal);

      preparedLines.push({
        menuItemId: dbItem.id,
        itemNameSnapshot: dbItem.name,
        variantNameSnapshot,
        unitPriceSnapshot: baseUnitPrice,
        quantity: reqItem.quantity,
        lineTotal,
        specialInstructions: reqItem.specialInstructions?.trim() ?? null,
        addons: selectedAddons.map((a) => ({
          addonNameSnapshot: a.name,
          unitPriceSnapshot: a.price,
        })),
      });
    }

    const orderNumber = `RV-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const createdOrder = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          restaurantId: session.restaurantId,
          branchId: session.branchId,
          tableId: session.tableId,
          tableSessionId: session.sessionId,
          orderNumber,
          idempotencyKey: dto.idempotencyKey,
          status: OrderStatus.PENDING,
          specialNotes: dto.specialNotes?.trim() ?? null,
          subtotal,
          items: {
            create: preparedLines.map((line) => ({
              menuItemId: line.menuItemId,
              itemNameSnapshot: line.itemNameSnapshot,
              variantNameSnapshot: line.variantNameSnapshot,
              unitPriceSnapshot: line.unitPriceSnapshot,
              quantity: line.quantity,
              lineTotal: line.lineTotal,
              specialInstructions: line.specialInstructions,
              addons: {
                create: line.addons,
              },
            })),
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: OrderStatus.PENDING,
              notes: 'Order placed by customer via QR session',
            },
          },
        },
        include: {
          items: { include: { addons: true } },
          table: { select: { tableNumber: true, name: true } },
        },
      });

      return order;
    });

    this.realtime.emitOrderCreated(session.restaurantId, {
      orderId: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      status: createdOrder.status,
      tableNumber: createdOrder.table.tableNumber,
      groupCode: session.groupCode,
      tableSessionId: session.sessionId,
      subtotal: createdOrder.subtotal.toString(),
      createdAt: createdOrder.createdAt,
    });

    void this.notifications.createNotification({
      restaurantId: session.restaurantId,
      type: 'ORDER_NEW',
      title: `New Order · Table ${createdOrder.table.tableNumber}`,
      body: `Order ${createdOrder.orderNumber} placed for ₹${createdOrder.subtotal.toString()}`,
      idempotencyKey: `notif-order-new-${createdOrder.id}`,
    });

    return createdOrder;
  }

  async listCustomerSessionOrders(session: ValidatedTableSession) {
    return this.prisma.order.findMany({
      where: {
        tableSessionId: session.sessionId,
        restaurantId: session.restaurantId,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { include: { addons: true } },
        table: { select: { tableNumber: true, name: true } },
      },
    });
  }

  async getCustomerOrder(session: ValidatedTableSession, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        tableSessionId: session.sessionId,
        restaurantId: session.restaurantId,
      },
      include: {
        items: { include: { addons: true } },
        table: { select: { tableNumber: true, name: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return order;
  }

  async listManagerOrders(restaurantId: string, status?: OrderStatus) {
    return this.prisma.order.findMany({
      where: {
        restaurantId,
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        table: { select: { id: true, tableNumber: true, name: true } },
        tableSession: { select: { id: true, groupCode: true, guestCount: true } },
        branch: { select: { id: true, name: true, code: true } },
        items: { include: { addons: true } },
      },
    });
  }

  async getManagerOrder(restaurantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: {
        table: { select: { id: true, tableNumber: true, name: true } },
        tableSession: { select: { id: true, groupCode: true, guestCount: true } },
        branch: { select: { id: true, name: true, code: true } },
        items: { include: { addons: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return order;
  }

  async acceptOrder(
    restaurantId: string,
    orderId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          status: OrderStatus.PENDING,
        },
        data: {
          status: OrderStatus.ACCEPTED,
          acceptedAt: now,
        },
      });

      if (result.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, restaurantId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException('Order not found');
        }
        throw new ConflictException(
          `Order cannot be accepted from status ${existing.status}`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.PENDING,
          toStatus: OrderStatus.ACCEPTED,
          changedById: actorUserId,
          notes: 'Accepted by manager',
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          items: { include: { addons: true } },
          table: { select: { tableNumber: true, name: true } },
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ORDER_ACCEPTED',
      entityType: 'Order',
      entityId: orderId,
      beforeState: { status: OrderStatus.PENDING },
      afterState: { status: OrderStatus.ACCEPTED },
      ipAddress,
    });

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        tableNumber: updated.table.tableNumber,
        status: updated.status,
      },
      updated.branchId,
    );
    this.realtime.emitKitchenOrderAccepted(restaurantId, updated.branchId, {
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      tableNumber: updated.table.tableNumber,
      status: updated.status,
    });

    void Promise.all([
      this.notifications.createNotification({
        restaurantId,
        type: 'KITCHEN_ORDER_ACCEPTED',
        title: `New Kitchen Order · Table ${updated.table.tableNumber}`,
        body: `Order ${updated.orderNumber} accepted — ready to prepare`,
        idempotencyKey: `notif-kitchen-acc-${updated.id}`,
      }),
      this.notifications.createNotification({
        restaurantId,
        type: 'ORDER_ACCEPTED',
        title: `Order Accepted · Table ${updated.table.tableNumber}`,
        body: `Order ${updated.orderNumber} accepted and sent to kitchen`,
        idempotencyKey: `notif-mgr-acc-${updated.id}`,
      }),
    ]);

    await this.billingService.syncBillForSession(updated.tableSessionId);

    return updated;
  }

  async markServed(
    restaurantId: string,
    branchId: string | null,
    orderId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          ...(branchId ? { branchId } : {}),
          status: OrderStatus.READY,
        },
        data: {
          status: OrderStatus.SERVED,
          servedAt: now,
        },
      });

      if (result.count === 0) {
        const existing = await tx.order.findFirst({
          where: {
            id: orderId,
            restaurantId,
            ...(branchId ? { branchId } : {}),
          },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException('Order not found');
        }
        throw new ConflictException(
          `Only READY orders can be marked SERVED (current status: ${existing.status})`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.READY,
          toStatus: OrderStatus.SERVED,
          changedById: actorUserId,
          notes: 'Marked SERVED by manager',
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          items: { include: { addons: true } },
          table: { select: { tableNumber: true, name: true } },
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ORDER_SERVED',
      entityType: 'Order',
      entityId: orderId,
      beforeState: { status: OrderStatus.READY },
      afterState: { status: OrderStatus.SERVED, servedAt: now.toISOString() },
      ipAddress,
    });

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        status: updated.status,
        servedAt: now.toISOString(),
      },
      updated.branchId,
    );

    return updated;
  }

  async rejectOrder(
    restaurantId: string,
    orderId: string,
    reason: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const cleanReason = reason.trim();

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          restaurantId,
          status: OrderStatus.PENDING,
        },
        data: {
          status: OrderStatus.REJECTED,
          rejectionReason: cleanReason,
        },
      });

      if (result.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, restaurantId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException('Order not found');
        }
        throw new ConflictException(
          `Order cannot be rejected from status ${existing.status}`,
        );
      }

      await tx.kitchenOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.PENDING,
          toStatus: OrderStatus.REJECTED,
          changedById: actorUserId,
          notes: cleanReason,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          items: { include: { addons: true } },
          table: { select: { tableNumber: true, name: true } },
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'ORDER_REJECTED',
      entityType: 'Order',
      entityId: orderId,
      reason: cleanReason,
      beforeState: { status: OrderStatus.PENDING },
      afterState: { status: OrderStatus.REJECTED, rejectionReason: cleanReason },
      ipAddress,
    });

    this.realtime.emitOrderStatusUpdated(
      restaurantId,
      updated.tableSessionId,
      {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        status: updated.status,
        rejectionReason: cleanReason,
      },
    );

    return updated;
  }
}
