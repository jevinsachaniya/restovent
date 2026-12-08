import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  TableSessionStatus,
  TaxType,
} from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { TABLE_SESSION_COOKIE } from '../qr-sessions/qr-sessions.service.js';
import {
  CreateTaxConfigDto,
  CustomerTestPayDto,
  GenerateBillDto,
  RecordBillPaymentDto,
  UpdateBillingSettingsDto,
  UpdateTaxConfigDto,
} from './dto/billing.dto.js';

export interface BillingSettings {
  discountAllowed: boolean;
  maxDiscountPercent: number;
  upiId: string | null;
  upiPayeeName: string | null;
  enableOnlineQrPayment: boolean;
}

const ELIGIBLE_BILL_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.SERVED,
];

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  // ==========================================
  // TAX CONFIG & BILLING SETTINGS
  // ==========================================

  async listTaxConfigs(restaurantId: string) {
    return this.prisma.taxConfig.findMany({
      where: { restaurantId },
      orderBy: [{ isServiceFee: 'asc' }, { createdAt: 'asc' }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async createTaxConfig(
    restaurantId: string,
    dto: CreateTaxConfigDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    if (dto.branchId) {
      await this.assertBranchBelongsToRestaurant(restaurantId, dto.branchId);
    }
    if (dto.type === TaxType.PERCENTAGE && dto.rate > 100) {
      throw new BadRequestException('Percentage rate cannot exceed 100');
    }

    const created = await this.prisma.taxConfig.create({
      data: {
        restaurantId,
        branchId: dto.branchId ?? null,
        name: dto.name.trim(),
        type: dto.type,
        rate: new Prisma.Decimal(dto.rate.toFixed(2)),
        isInclusive: dto.isServiceFee ? false : (dto.isInclusive ?? false),
        isServiceFee: dto.isServiceFee ?? false,
        isActive: dto.isActive ?? true,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TAX_CONFIG_CREATED',
      entityType: 'TaxConfig',
      entityId: created.id,
      afterState: {
        name: created.name,
        type: created.type,
        rate: created.rate.toString(),
        isInclusive: created.isInclusive,
        isServiceFee: created.isServiceFee,
      },
      ipAddress,
    });

    return created;
  }

  async updateTaxConfig(
    restaurantId: string,
    configId: string,
    dto: UpdateTaxConfigDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.taxConfig.findFirst({
      where: { id: configId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Tax configuration not found');
    }

    const nextType = dto.type ?? existing.type;
    const nextRate = dto.rate ?? Number(existing.rate);
    if (nextType === TaxType.PERCENTAGE && nextRate > 100) {
      throw new BadRequestException('Percentage rate cannot exceed 100');
    }

    const updated = await this.prisma.taxConfig.update({
      where: { id: configId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.rate !== undefined
          ? { rate: new Prisma.Decimal(dto.rate.toFixed(2)) }
          : {}),
        ...(dto.isInclusive !== undefined
          ? { isInclusive: dto.isInclusive }
          : {}),
        ...(dto.isServiceFee !== undefined
          ? { isServiceFee: dto.isServiceFee }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TAX_CONFIG_UPDATED',
      entityType: 'TaxConfig',
      entityId: configId,
      beforeState: {
        name: existing.name,
        rate: existing.rate.toString(),
        isInclusive: existing.isInclusive,
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        rate: updated.rate.toString(),
        isInclusive: updated.isInclusive,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async deleteTaxConfig(
    restaurantId: string,
    configId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.taxConfig.findFirst({
      where: { id: configId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Tax configuration not found');
    }

    await this.prisma.taxConfig.delete({ where: { id: configId } });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TAX_CONFIG_DELETED',
      entityType: 'TaxConfig',
      entityId: configId,
      beforeState: { name: existing.name, rate: existing.rate.toString() },
      ipAddress,
    });

    return { success: true };
  }

  async getBillingSettings(restaurantId: string): Promise<BillingSettings> {
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { settings: true },
    });

    const settings = (restaurant.settings as Record<string, unknown> | null) ?? {};
    const billing =
      (settings.billing as Partial<BillingSettings> | undefined) ?? {};

    return {
      discountAllowed: billing.discountAllowed ?? true,
      maxDiscountPercent:
        typeof billing.maxDiscountPercent === 'number'
          ? billing.maxDiscountPercent
          : 100,
      upiId: typeof billing.upiId === 'string' && billing.upiId.trim() ? billing.upiId.trim() : null,
      upiPayeeName:
        typeof billing.upiPayeeName === 'string' && billing.upiPayeeName.trim()
          ? billing.upiPayeeName.trim()
          : null,
      enableOnlineQrPayment: billing.enableOnlineQrPayment ?? true,
    };
  }

  async updateBillingSettings(
    restaurantId: string,
    dto: UpdateBillingSettingsDto,
    actorUserId: string,
    ipAddress?: string,
  ): Promise<BillingSettings> {
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { settings: true },
    });

    const currentSettings =
      (restaurant.settings as Record<string, unknown> | null) ?? {};
    const currentBilling =
      (currentSettings.billing as Partial<BillingSettings> | undefined) ?? {};

    const nextUpiId =
      dto.upiId !== undefined
        ? dto.upiId.trim() || null
        : currentBilling.upiId ?? null;
    const nextPayeeName =
      dto.upiPayeeName !== undefined
        ? dto.upiPayeeName.trim() || null
        : currentBilling.upiPayeeName ?? null;

    const nextBilling: BillingSettings = {
      discountAllowed:
        dto.discountAllowed ?? currentBilling.discountAllowed ?? true,
      maxDiscountPercent:
        dto.maxDiscountPercent ?? currentBilling.maxDiscountPercent ?? 100,
      upiId: nextUpiId,
      upiPayeeName: nextPayeeName,
      enableOnlineQrPayment:
        dto.enableOnlineQrPayment ?? currentBilling.enableOnlineQrPayment ?? true,
    };

    await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: {
        settings: {
          ...currentSettings,
          billing: nextBilling,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'BILLING_SETTINGS_UPDATED',
      entityType: 'Restaurant',
      entityId: restaurantId,
      beforeState: currentBilling,
      afterState: nextBilling,
      ipAddress,
    });

    return nextBilling;
  }

  // ==========================================
  // ACTIVE TABLE SESSIONS & BILL GENERATION
  // ==========================================

  async listTableSessions(restaurantId: string, branchId: string | null) {
    return this.prisma.tableSession.findMany({
      where: {
        restaurantId,
        ...(branchId ? { branchId } : {}),
        status: TableSessionStatus.ACTIVE,
      },
      orderBy: { startedAt: 'desc' },
      include: {
        table: { select: { id: true, tableNumber: true, name: true } },
        branch: { select: { id: true, name: true, code: true } },
        orders: {
          where: { status: { in: ELIGIBLE_BILL_ORDER_STATUSES } },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            subtotal: true,
            createdAt: true,
          },
        },
        bill: {
          select: {
            id: true,
            billNumber: true,
            grandTotal: true,
            paidAmount: true,
            paymentStatus: true,
            billStatus: true,
          },
        },
      },
    });
  }

  async listPayments(restaurantId: string, branchId: string | null) {
    const payments = await this.prisma.billPayment.findMany({
      where: {
        restaurantId,
        ...(branchId ? { branchId } : {}),
      },
      orderBy: { paidAt: 'desc' },
      take: 100,
      include: {
        bill: {
          select: {
            id: true,
            billNumber: true,
            grandTotal: true,
            tableSession: {
              select: {
                table: {
                  select: { tableNumber: true, name: true },
                },
              },
            },
          },
        },
      },
    });

    const staffIds = Array.from(
      new Set(
        payments
          .map((p) => p.recordedById)
          .filter((id) => id && id !== 'CUSTOMER_TEST_PAY'),
      ),
    );

    const staffUsers =
      staffIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: staffIds } },
            select: { id: true, fullName: true },
          })
        : [];
    const staffNameMap = new Map(staffUsers.map((u) => [u.id, u.fullName]));

    return payments.map((p) => ({
      id: p.id,
      billId: p.bill.id,
      billNumber: p.bill.billNumber,
      tableNumber: p.bill.tableSession.table.tableNumber,
      tableName: p.bill.tableSession.table.name,
      amount: p.amount.toString(),
      billGrandTotal: p.bill.grandTotal.toString(),
      method: p.method,
      status: p.status,
      transactionId: p.referenceNote || p.idempotencyKey,
      referenceNote: p.referenceNote,
      paidBy:
        p.recordedById === 'CUSTOMER_TEST_PAY'
          ? 'Customer (Online QR)'
          : (staffNameMap.get(p.recordedById) ?? 'Restaurant Staff'),
      paidAt: p.paidAt.toISOString(),
    }));
  }

  async listBills(restaurantId: string, branchId: string | null) {
    return this.prisma.bill.findMany({
      where: {
        restaurantId,
        ...(branchId ? { branchId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        tableSession: {
          select: {
            id: true,
            status: true,
            table: { select: { id: true, tableNumber: true, name: true } },
          },
        },
        branch: { select: { id: true, name: true, code: true } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async getBillById(
    restaurantId: string,
    branchId: string | null,
    billId: string,
  ) {
    const bill = await this.prisma.bill.findFirst({
      where: {
        id: billId,
        restaurantId,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        items: true,
        payments: { orderBy: { createdAt: 'asc' } },
        tableSession: {
          select: {
            id: true,
            status: true,
            startedAt: true,
            closedAt: true,
            table: { select: { id: true, tableNumber: true, name: true } },
          },
        },
        branch: { select: { id: true, name: true, code: true } },
      },
    });

    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const restaurantDetails = await this.getRestaurantReceiptDetails(
      restaurantId,
      bill.tableSession.table.tableNumber,
    );

    return {
      ...bill,
      restaurantDetails,
    };
  }

  async generateBillForSession(
    restaurantId: string,
    branchId: string | null,
    sessionId: string,
    dto: GenerateBillDto,
    actorUserId: string | null,
    ipAddress?: string,
  ) {
    const billingSettings = await this.getBillingSettings(restaurantId);

    const bill = await this.prisma.$transaction(async (tx) => {
      // Row lock on table_session prevents concurrent duplicate bill generation
      await tx.$executeRawUnsafe(
        'SELECT id FROM table_sessions WHERE id = ? FOR UPDATE',
        sessionId,
      );

      const session = await tx.tableSession.findFirst({
        where: {
          id: sessionId,
          restaurantId,
          ...(branchId ? { branchId } : {}),
        },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              phone: true,
              address: true,
              city: true,
              state: true,
            },
          },
          branch: {
            select: { id: true, name: true, code: true, address: true, phone: true },
          },
          table: {
            select: { id: true, tableNumber: true, name: true },
          },
        },
      });

      if (!session) {
        throw new NotFoundException('Table session not found');
      }

      const existingBill = await tx.bill.findUnique({
        where: { tableSessionId: sessionId },
        include: { items: true, payments: true },
      });

      if (existingBill) {
        if (
          dto.idempotencyKey &&
          existingBill.idempotencyKey === dto.idempotencyKey
        ) {
          return existingBill;
        }
        throw new ConflictException(
          'A bill has already been generated for this table session',
        );
      }

      if (dto.idempotencyKey) {
        const dupKey = await tx.bill.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (dupKey) {
          throw new ConflictException('Idempotency key already used');
        }
      }

      const orders = await tx.order.findMany({
        where: {
          tableSessionId: sessionId,
          restaurantId,
          branchId: session.branchId,
          status: { in: ELIGIBLE_BILL_ORDER_STATUSES },
        },
        orderBy: { createdAt: 'asc' },
        include: {
          items: { include: { addons: true } },
        },
      });

      if (orders.length === 0) {
        throw new BadRequestException(
          'No eligible accepted/prepared/served orders found for this table session',
        );
      }

      let subtotal = new Prisma.Decimal(0);
      for (const ord of orders) {
        subtotal = subtotal.add(ord.subtotal);
      }
      subtotal = subtotal.toDecimalPlaces(2);

      // Discount calculation & limit validation
      let discountAmount = new Prisma.Decimal(0);
      let discountSnapshot: Record<string, unknown> | null = null;

      if (dto.discountType && dto.discountValue && dto.discountValue > 0) {
        if (!billingSettings.discountAllowed) {
          throw new ForbiddenException(
            'Discounts are disabled for this restaurant',
          );
        }

        const valDec = new Prisma.Decimal(dto.discountValue.toFixed(2));
        if (dto.discountType === 'PERCENTAGE') {
          if (dto.discountValue > billingSettings.maxDiscountPercent) {
            throw new BadRequestException(
              `Discount exceeds maximum allowed ${billingSettings.maxDiscountPercent}%`,
            );
          }
          discountAmount = subtotal.mul(valDec).div(100).toDecimalPlaces(2);
        } else {
          if (valDec.gt(subtotal)) {
            throw new BadRequestException(
              'Fixed discount cannot exceed subtotal',
            );
          }
          const maxAllowedAmount = subtotal
            .mul(new Prisma.Decimal(billingSettings.maxDiscountPercent))
            .div(100)
            .toDecimalPlaces(2);
          if (valDec.gt(maxAllowedAmount)) {
            throw new BadRequestException(
              `Discount exceeds maximum allowed ${billingSettings.maxDiscountPercent}% (₹${maxAllowedAmount.toString()})`,
            );
          }
          discountAmount = valDec;
        }

        discountSnapshot = {
          type: dto.discountType,
          value: dto.discountValue,
          amount: discountAmount.toString(),
          reason: dto.discountReason?.trim() ?? null,
        };
      }

      const afterDiscount = subtotal.sub(discountAmount).toDecimalPlaces(2);

      // Fetch active tax and service charge configs for this restaurant/branch
      const configs = await tx.taxConfig.findMany({
        where: {
          restaurantId,
          isActive: true,
          OR: [{ branchId: null }, { branchId: session.branchId }],
        },
        orderBy: [{ isServiceFee: 'asc' }, { createdAt: 'asc' }],
      });

      const taxBreakdown: {
        id: string;
        name: string;
        type: TaxType;
        rate: string;
        isInclusive: boolean;
        isServiceFee: boolean;
        amount: string;
      }[] = [];

      let exclusiveTaxTotal = new Prisma.Decimal(0);
      let inclusiveTaxTotal = new Prisma.Decimal(0);
      let serviceChargeTotal = new Prisma.Decimal(0);

      for (const cfg of configs) {
        if (cfg.isServiceFee) {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount.mul(cfg.rate).div(100).toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          serviceChargeTotal = serviceChargeTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: false,
            isServiceFee: true,
            amount: amt.toString(),
          });
        } else if (cfg.isInclusive) {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount
                  .mul(cfg.rate)
                  .div(new Prisma.Decimal(100).add(cfg.rate))
                  .toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          inclusiveTaxTotal = inclusiveTaxTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: true,
            isServiceFee: false,
            amount: amt.toString(),
          });
        } else {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount.mul(cfg.rate).div(100).toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          exclusiveTaxTotal = exclusiveTaxTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: false,
            isServiceFee: false,
            amount: amt.toString(),
          });
        }
      }

      const taxTotal = exclusiveTaxTotal
        .add(inclusiveTaxTotal)
        .toDecimalPlaces(2);
      const taxableAmount = afterDiscount
        .sub(inclusiveTaxTotal)
        .toDecimalPlaces(2);
      const grandTotal = afterDiscount
        .add(exclusiveTaxTotal)
        .add(serviceChargeTotal)
        .toDecimalPlaces(2);

      const billNumber = `INV-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;

      const billItemsData = orders.flatMap((ord) =>
        ord.items.map((item) => ({
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          itemName: item.itemNameSnapshot,
          variantName: item.variantNameSnapshot,
          addonsSnapshot: item.addons.map((a) => ({
            name: a.addonNameSnapshot,
            price: a.unitPriceSnapshot.toString(),
          })) as unknown as Prisma.InputJsonValue,
          quantity: item.quantity,
          unitPrice: item.unitPriceSnapshot,
          lineTotal: item.lineTotal,
        })),
      );

      const created = await tx.bill.create({
        data: {
          restaurantId,
          branchId: session.branchId,
          tableSessionId: sessionId,
          billNumber,
          billStatus: 'ISSUED',
          idempotencyKey: dto.idempotencyKey,
          subtotal,
          discountAmount,
          discountSnapshot: discountSnapshot
            ? (discountSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          taxableAmount,
          taxBreakdown: taxBreakdown as unknown as Prisma.InputJsonValue,
          taxTotal,
          serviceCharge: serviceChargeTotal.toDecimalPlaces(2),
          grandTotal,
          paidAmount: new Prisma.Decimal(0),
          paymentStatus:
            grandTotal.lte(0) ? PaymentStatus.PAID : PaymentStatus.PENDING,
          restaurantSnapshot: {
            restaurant: session.restaurant,
            branch: session.branch,
            table: session.table,
          } as unknown as Prisma.InputJsonValue,
          items: {
            create: billItemsData,
          },
        },
        include: {
          items: true,
          payments: true,
        },
      });

      return created;
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'BILL_GENERATED',
      entityType: 'Bill',
      entityId: bill.id,
      afterState: {
        billNumber: bill.billNumber,
        tableSessionId: sessionId,
        subtotal: bill.subtotal.toString(),
        discountAmount: bill.discountAmount.toString(),
        taxTotal: bill.taxTotal.toString(),
        serviceCharge: bill.serviceCharge.toString(),
        grandTotal: bill.grandTotal.toString(),
      },
      ipAddress,
    });

    return bill;
  }

  // ==========================================
  // PAYMENT RECORDING & SESSION CLOSURE
  // ==========================================

  async recordPayment(
    restaurantId: string,
    branchId: string | null,
    billId: string,
    dto: RecordBillPaymentDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const paymentAmount = new Prisma.Decimal(dto.amount.toFixed(2));
    const now = new Date();

    const updatedBill = await this.prisma.$transaction(async (tx) => {
      const existingPayment = await tx.billPayment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existingPayment) {
        if (existingPayment.billId === billId) {
          return tx.bill.findUniqueOrThrow({
            where: { id: billId },
            include: { items: true, payments: true },
          });
        }
        throw new ConflictException('Payment idempotency key already used');
      }

      // Row lock on bill prevents concurrent overpayment
      await tx.$executeRawUnsafe(
        'SELECT id FROM bills WHERE id = ? FOR UPDATE',
        billId,
      );

      const bill = await tx.bill.findFirst({
        where: {
          id: billId,
          restaurantId,
          ...(branchId ? { branchId } : {}),
        },
      });
      if (!bill) {
        throw new NotFoundException('Bill not found');
      }

      const outstanding = bill.grandTotal.sub(bill.paidAmount);
      if (outstanding.lte(0)) {
        throw new BadRequestException('Bill is already fully paid');
      }
      if (paymentAmount.gt(outstanding)) {
        throw new BadRequestException(
          `Payment ₹${paymentAmount.toString()} exceeds outstanding balance ₹${outstanding.toString()}`,
        );
      }

      await tx.billPayment.create({
        data: {
          restaurantId,
          branchId: bill.branchId,
          billId,
          amount: paymentAmount,
          method: dto.method as PaymentMethod,
          status: PaymentStatus.PAID,
          referenceNote: dto.referenceNote?.trim() ?? null,
          idempotencyKey: dto.idempotencyKey,
          recordedById: actorUserId,
          paidAt: now,
        },
      });

      const nextPaidAmount = bill.paidAmount.add(paymentAmount).toDecimalPlaces(2);
      const isFullyPaid = nextPaidAmount.gte(bill.grandTotal);

      return tx.bill.update({
        where: { id: billId },
        data: {
          paidAmount: nextPaidAmount,
          paymentStatus: isFullyPaid
            ? PaymentStatus.PAID
            : PaymentStatus.PARTIALLY_PAID,
          paymentMethod: dto.method as PaymentMethod,
          paidAt: isFullyPaid ? now : bill.paidAt,
          billStatus: isFullyPaid ? 'SETTLED' : 'ISSUED',
        },
        include: {
          items: true,
          payments: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'BILL_PAYMENT_RECORDED',
      entityType: 'Bill',
      entityId: billId,
      afterState: {
        amount: paymentAmount.toString(),
        method: dto.method,
        paidAmount: updatedBill.paidAmount.toString(),
        paymentStatus: updatedBill.paymentStatus,
      },
      ipAddress,
    });

    return updatedBill;
  }

  async closeTableSession(
    restaurantId: string,
    branchId: string | null,
    sessionId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const now = new Date();

    const closed = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT id FROM table_sessions WHERE id = ? FOR UPDATE',
        sessionId,
      );

      const session = await tx.tableSession.findFirst({
        where: {
          id: sessionId,
          restaurantId,
          ...(branchId ? { branchId } : {}),
        },
      });

      if (!session) {
        throw new NotFoundException('Table session not found');
      }
      if (session.status === TableSessionStatus.CLOSED) {
        throw new ConflictException('Table session is already closed');
      }

      const bill = await tx.bill.findUnique({
        where: { tableSessionId: sessionId },
      });

      if (!bill) {
        throw new BadRequestException(
          'Cannot close table session before generating and settling the bill',
        );
      }

      if (
        bill.paymentStatus !== PaymentStatus.PAID ||
        bill.paidAmount.lt(bill.grandTotal)
      ) {
        const remaining = bill.grandTotal.sub(bill.paidAmount);
        throw new BadRequestException(
          `Cannot close table session with outstanding balance ₹${remaining.toString()}`,
        );
      }

      const closedSession = await tx.tableSession.update({
        where: { id: sessionId },
        data: {
          status: TableSessionStatus.CLOSED,
          closedAt: now,
          closedById: actorUserId,
        },
      });

      await tx.groupInvitation.updateMany({
        where: { tableSessionId: sessionId, isActive: true },
        data: {
          isActive: false,
          revokedAt: now,
          revokedById: actorUserId,
        },
      });

      return closedSession;
    });

    this.realtime.emitGroupEvent(
      restaurantId,
      'group.session_closed',
      {
        sessionId: closed.id,
        tableId: closed.tableId,
        groupCode: closed.groupCode,
        guestCount: closed.guestCount,
      },
      closed.id,
    );

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'TABLE_SESSION_CLOSED',
      entityType: 'TableSession',
      entityId: sessionId,
      afterState: {
        status: closed.status,
        closedAt: now.toISOString(),
      },
      ipAddress,
    });

    return closed;
  }

  // ==========================================
  // CUSTOMER SAFE BILL VIEW
  // ==========================================

  async getCustomerBillFromRequest(req: Request) {
    const rawToken = req.cookies?.[TABLE_SESSION_COOKIE] as string | undefined;
    if (!rawToken || rawToken.trim().length < 32) {
      throw new UnauthorizedException('Valid table session cookie required');
    }

    const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
    const session = await this.prisma.tableSession.findUnique({
      where: { sessionToken: tokenHash },
      select: { id: true, restaurantId: true, status: true },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid table session');
    }

    const bill = await this.prisma.bill.findUnique({
      where: { tableSessionId: session.id },
      select: {
        billNumber: true,
        billStatus: true,
        subtotal: true,
        discountAmount: true,
        taxableAmount: true,
        taxBreakdown: true,
        taxTotal: true,
        serviceCharge: true,
        grandTotal: true,
        paidAmount: true,
        paymentStatus: true,
        restaurantSnapshot: true,
        createdAt: true,
        items: {
          select: {
            id: true,
            orderNumber: true,
            itemName: true,
            variantName: true,
            addonsSnapshot: true,
            quantity: true,
            unitPrice: true,
            lineTotal: true,
          },
        },
      },
    });

    if (!bill) {
      throw new NotFoundException('No bill generated for this table session yet');
    }

    const snap = bill.restaurantSnapshot as {
      table?: { tableNumber?: string };
    } | null;
    const restaurantDetails = await this.getRestaurantReceiptDetails(
      session.restaurantId,
      snap?.table?.tableNumber ?? undefined,
    );

    return {
      sessionStatus: session.status,
      bill: {
        ...bill,
        restaurantDetails,
      },
    };
  }

  private async getRestaurantReceiptDetails(
    restaurantId: string,
    tableNumber?: string,
  ) {
    const [restaurant, managerUser] = await Promise.all([
      this.prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          name: true,
          phone: true,
          email: true,
          address: true,
          city: true,
          state: true,
          settings: true,
        },
      }),
      this.prisma.restaurantUser.findFirst({
        where: {
          restaurantId,
          isActive: true,
          user: {
            userRoles: {
              some: {
                restaurantId,
                role: { name: 'RESTAURANT_MANAGER' },
              },
            },
          },
        },
        select: {
          user: { select: { fullName: true } },
        },
      }),
    ]);

    const addressParts = [
      restaurant?.address,
      restaurant?.city,
      restaurant?.state,
    ].filter(Boolean);

    const rawSettings = (restaurant?.settings as Record<string, unknown> | null) ?? {};
    const billingSettings =
      (rawSettings.billing as Partial<BillingSettings> | undefined) ?? {};

    return {
      restaurantName: restaurant?.name ?? 'RESTOVENT Restaurant',
      ownerName: managerUser?.user.fullName ?? null,
      phone: restaurant?.phone ?? null,
      email: restaurant?.email ?? null,
      address: addressParts.length > 0 ? addressParts.join(', ') : null,
      tableNumber: tableNumber ?? null,
      upiId:
        typeof billingSettings.upiId === 'string' && billingSettings.upiId.trim()
          ? billingSettings.upiId.trim()
          : null,
      upiPayeeName:
        typeof billingSettings.upiPayeeName === 'string' &&
        billingSettings.upiPayeeName.trim()
          ? billingSettings.upiPayeeName.trim()
          : null,
    };
  }

  async generateOrSyncCustomerBillFromRequest(req: Request) {
    const rawToken = req.cookies?.[TABLE_SESSION_COOKIE] as string | undefined;
    if (!rawToken || rawToken.trim().length < 32) {
      throw new UnauthorizedException('Valid table session cookie required');
    }

    const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
    const session = await this.prisma.tableSession.findUnique({
      where: { sessionToken: tokenHash },
      select: { id: true, restaurantId: true, status: true },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid table session');
    }

    const existing = await this.prisma.bill.findUnique({
      where: { tableSessionId: session.id },
      select: { id: true },
    });

    if (existing) {
      if (session.status === TableSessionStatus.ACTIVE) {
        await this.syncBillForSession(session.id);
      }
      return this.getCustomerBillFromRequest(req);
    }

    if (session.status !== TableSessionStatus.ACTIVE) {
      throw new UnauthorizedException(
        `Cannot generate bill for ${session.status.toLowerCase()} session`,
      );
    }

    await this.generateBillForSession(
      session.restaurantId,
      null,
      session.id,
      { idempotencyKey: `cust-bill-${session.id}-${randomBytes(4).toString('hex')}` },
      null,
      req.ip,
    );

    return this.getCustomerBillFromRequest(req);
  }

  async recordCustomerTestPaymentFromRequest(
    req: Request,
    dto: CustomerTestPayDto,
  ) {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ENABLE_TEMP_TEST_PAYMENT !== 'true'
    ) {
      throw new ForbiddenException(
        'Temporary test payment is disabled in production. Use a verified payment gateway.',
      );
    }

    const rawToken = req.cookies?.[TABLE_SESSION_COOKIE] as string | undefined;
    if (!rawToken || rawToken.trim().length < 32) {
      throw new UnauthorizedException('Valid table session cookie required');
    }

    const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
    const session = await this.prisma.tableSession.findUnique({
      where: { sessionToken: tokenHash },
      select: { id: true, restaurantId: true, status: true },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid table session');
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const existingPayment = await tx.billPayment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        select: { id: true, billId: true },
      });
      if (existingPayment) {
        return { billId: existingPayment.billId, alreadyProcessed: true };
      }

      const existingBill = await tx.bill.findUnique({
        where: { tableSessionId: session.id },
        select: { id: true },
      });
      if (!existingBill) {
        throw new NotFoundException(
          'No bill generated for this table session yet',
        );
      }

      await tx.$executeRawUnsafe(
        'SELECT id FROM bills WHERE id = ? FOR UPDATE',
        existingBill.id,
      );

      const bill = await tx.bill.findUniqueOrThrow({
        where: { id: existingBill.id },
      });

      const outstanding = bill.grandTotal.sub(bill.paidAmount);
      if (outstanding.lte(0)) {
        throw new BadRequestException('Bill is already fully paid');
      }

      await tx.billPayment.create({
        data: {
          restaurantId: bill.restaurantId,
          branchId: bill.branchId,
          billId: bill.id,
          amount: outstanding,
          method: dto.method as PaymentMethod,
          status: PaymentStatus.PAID,
          referenceNote:
            dto.referenceNote?.trim() ||
            `Temporary Online Test Payment (${dto.method})`,
          idempotencyKey: dto.idempotencyKey,
          recordedById: 'CUSTOMER_TEST_PAY',
          paidAt: now,
        },
      });

      await tx.bill.update({
        where: { id: bill.id },
        data: {
          paidAmount: bill.grandTotal,
          paymentStatus: PaymentStatus.PAID,
          paymentMethod: dto.method as PaymentMethod,
          paidAt: now,
          billStatus: 'SETTLED',
        },
      });

      return {
        billId: bill.id,
        amount: outstanding.toString(),
        alreadyProcessed: false,
      };
    });

    if (!result.alreadyProcessed) {
      this.realtime.emitGroupEvent(
        session.restaurantId,
        'group.payment_completed',
        {
          sessionId: session.id,
          billId: result.billId,
          amount: result.amount,
          method: dto.method,
        },
        session.id,
      );
      await this.auditLog.log({
        restaurantId: session.restaurantId,
        actorUserId: null,
        action: 'CUSTOMER_TEST_PAYMENT_RECORDED',
        entityType: 'Bill',
        entityId: result.billId,
        afterState: {
          amount: result.amount,
          method: dto.method,
          paymentStatus: PaymentStatus.PAID,
        },
        ipAddress: req.ip,
      });
    }

    return this.getCustomerBillFromRequest(req);
  }

  async syncBillForSession(sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT id FROM table_sessions WHERE id = ? FOR UPDATE',
        sessionId,
      );

      const bill = await tx.bill.findUnique({
        where: { tableSessionId: sessionId },
      });
      if (!bill || bill.billStatus === 'VOID') {
        return;
      }

      const orders = await tx.order.findMany({
        where: {
          tableSessionId: sessionId,
          restaurantId: bill.restaurantId,
          branchId: bill.branchId,
          status: { in: ELIGIBLE_BILL_ORDER_STATUSES },
        },
        orderBy: { createdAt: 'asc' },
        include: { items: { include: { addons: true } } },
      });

      if (orders.length === 0) {
        return;
      }

      let subtotal = new Prisma.Decimal(0);
      for (const ord of orders) {
        subtotal = subtotal.add(ord.subtotal);
      }
      subtotal = subtotal.toDecimalPlaces(2);

      let discountAmount = new Prisma.Decimal(0);
      const discSnap = bill.discountSnapshot as
        | { type?: 'PERCENTAGE' | 'FIXED'; value?: number }
        | null;
      if (discSnap?.type && discSnap.value && discSnap.value > 0) {
        const valDec = new Prisma.Decimal(Number(discSnap.value).toFixed(2));
        if (discSnap.type === 'PERCENTAGE') {
          discountAmount = subtotal.mul(valDec).div(100).toDecimalPlaces(2);
        } else {
          discountAmount = valDec.gt(subtotal) ? subtotal : valDec;
        }
      }

      const afterDiscount = subtotal.sub(discountAmount).toDecimalPlaces(2);

      const configs = await tx.taxConfig.findMany({
        where: {
          restaurantId: bill.restaurantId,
          isActive: true,
          OR: [{ branchId: null }, { branchId: bill.branchId }],
        },
        orderBy: [{ isServiceFee: 'asc' }, { createdAt: 'asc' }],
      });

      const taxBreakdown: {
        id: string;
        name: string;
        type: TaxType;
        rate: string;
        isInclusive: boolean;
        isServiceFee: boolean;
        amount: string;
      }[] = [];

      let exclusiveTaxTotal = new Prisma.Decimal(0);
      let inclusiveTaxTotal = new Prisma.Decimal(0);
      let serviceChargeTotal = new Prisma.Decimal(0);

      for (const cfg of configs) {
        if (cfg.isServiceFee) {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount.mul(cfg.rate).div(100).toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          serviceChargeTotal = serviceChargeTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: false,
            isServiceFee: true,
            amount: amt.toString(),
          });
        } else if (cfg.isInclusive) {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount
                  .mul(cfg.rate)
                  .div(new Prisma.Decimal(100).add(cfg.rate))
                  .toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          inclusiveTaxTotal = inclusiveTaxTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: true,
            isServiceFee: false,
            amount: amt.toString(),
          });
        } else {
          const amt =
            cfg.type === TaxType.PERCENTAGE
              ? afterDiscount.mul(cfg.rate).div(100).toDecimalPlaces(2)
              : cfg.rate.toDecimalPlaces(2);
          exclusiveTaxTotal = exclusiveTaxTotal.add(amt);
          taxBreakdown.push({
            id: cfg.id,
            name: cfg.name,
            type: cfg.type,
            rate: cfg.rate.toString(),
            isInclusive: false,
            isServiceFee: false,
            amount: amt.toString(),
          });
        }
      }

      const taxTotal = exclusiveTaxTotal
        .add(inclusiveTaxTotal)
        .toDecimalPlaces(2);
      const taxableAmount = afterDiscount
        .sub(inclusiveTaxTotal)
        .toDecimalPlaces(2);
      const grandTotal = afterDiscount
        .add(exclusiveTaxTotal)
        .add(serviceChargeTotal)
        .toDecimalPlaces(2);

      const isFullyPaid = bill.paidAmount.gte(grandTotal);
      const paymentStatus = isFullyPaid
        ? PaymentStatus.PAID
        : bill.paidAmount.gt(0)
          ? PaymentStatus.PARTIALLY_PAID
          : PaymentStatus.PENDING;

      await tx.billItem.deleteMany({ where: { billId: bill.id } });
      await tx.billItem.createMany({
        data: orders.flatMap((ord) =>
          ord.items.map((item) => ({
            billId: bill.id,
            orderId: ord.id,
            orderNumber: ord.orderNumber,
            itemName: item.itemNameSnapshot,
            variantName: item.variantNameSnapshot,
            addonsSnapshot: item.addons.map((a) => ({
              name: a.addonNameSnapshot,
              price: a.unitPriceSnapshot.toString(),
            })) as unknown as Prisma.InputJsonValue,
            quantity: item.quantity,
            unitPrice: item.unitPriceSnapshot,
            lineTotal: item.lineTotal,
          })),
        ),
      });

      await tx.bill.update({
        where: { id: bill.id },
        data: {
          subtotal,
          discountAmount,
          taxableAmount,
          taxBreakdown: taxBreakdown as unknown as Prisma.InputJsonValue,
          taxTotal,
          serviceCharge: serviceChargeTotal.toDecimalPlaces(2),
          grandTotal,
          paymentStatus,
          billStatus: isFullyPaid ? 'SETTLED' : 'ISSUED',
        },
      });
    });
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
