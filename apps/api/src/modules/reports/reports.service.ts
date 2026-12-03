import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSalesSummary(
    restaurantId: string,
    branchId: string | null,
    from?: string,
    to?: string,
  ) {
    const startDate = from ? this.parseStartDate(from) : this.startOfToday();
    const endDate = to ? this.parseEndDate(to) : this.endOfToday();

    if (startDate > endDate) {
      throw new BadRequestException('from date cannot be after to date');
    }

    const billWhere: Prisma.BillWhereInput = {
      restaurantId,
      ...(branchId ? { branchId } : {}),
      billStatus: { not: 'VOID' },
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    };

    const bills = await this.prisma.bill.findMany({
      where: billWhere,
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        subtotal: true,
        discountAmount: true,
        taxTotal: true,
        serviceCharge: true,
        grandTotal: true,
        paidAmount: true,
        paymentStatus: true,
        createdAt: true,
      },
    });

    let totalSales = new Prisma.Decimal(0);
    let paidAmount = new Prisma.Decimal(0);
    let taxCollected = new Prisma.Decimal(0);
    let serviceCharges = new Prisma.Decimal(0);
    let discounts = new Prisma.Decimal(0);

    const dailyMap = new Map<
      string,
      {
        date: string;
        billsCount: number;
        totalSales: Prisma.Decimal;
        paidAmount: Prisma.Decimal;
      }
    >();

    for (const bill of bills) {
      totalSales = totalSales.add(bill.grandTotal);
      paidAmount = paidAmount.add(bill.paidAmount);
      taxCollected = taxCollected.add(bill.taxTotal);
      serviceCharges = serviceCharges.add(bill.serviceCharge);
      discounts = discounts.add(bill.discountAmount);

      const dayKey = bill.createdAt.toISOString().slice(0, 10);
      const existing = dailyMap.get(dayKey) ?? {
        date: dayKey,
        billsCount: 0,
        totalSales: new Prisma.Decimal(0),
        paidAmount: new Prisma.Decimal(0),
      };
      existing.billsCount += 1;
      existing.totalSales = existing.totalSales.add(bill.grandTotal);
      existing.paidAmount = existing.paidAmount.add(bill.paidAmount);
      dailyMap.set(dayKey, existing);
    }

    const outstandingAmount = totalSales.sub(paidAmount).toDecimalPlaces(2);

    // Payment method breakdown from verified PAID bill_payments
    const payments = await this.prisma.billPayment.findMany({
      where: {
        restaurantId,
        ...(branchId ? { branchId } : {}),
        status: PaymentStatus.PAID,
        paidAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      select: {
        method: true,
        amount: true,
      },
    });

    const methodMap = new Map<string, { method: string; count: number; total: Prisma.Decimal }>();
    for (const p of payments) {
      const rec = methodMap.get(p.method) ?? {
        method: p.method,
        count: 0,
        total: new Prisma.Decimal(0),
      };
      rec.count += 1;
      rec.total = rec.total.add(p.amount);
      methodMap.set(p.method, rec);
    }

    // Hourly order distribution & status breakdown
    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId,
        ...(branchId ? { branchId } : {}),
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      select: {
        status: true,
        subtotal: true,
        createdAt: true,
      },
    });

    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: this.formatHourLabel(hour),
      ordersCount: 0,
      revenue: new Prisma.Decimal(0),
    }));

    const statusMap = new Map<string, number>();
    let activeOrderRevenue = new Prisma.Decimal(0);
    let activeOrderCount = 0;

    for (const ord of orders) {
      statusMap.set(ord.status, (statusMap.get(ord.status) ?? 0) + 1);
      if (ord.status !== 'REJECTED' && ord.status !== 'CANCELLED') {
        const hr = ord.createdAt.getHours();
        const bucket = hourlyBuckets[hr];
        if (bucket) {
          bucket.ordersCount += 1;
          bucket.revenue = bucket.revenue.add(ord.subtotal);
        }
        activeOrderCount += 1;
        activeOrderRevenue = activeOrderRevenue.add(ord.subtotal);
      }
    }

    const hourlyOrders = hourlyBuckets.map((b) => ({
      hour: b.hour,
      label: b.label,
      ordersCount: b.ordersCount,
      revenue: b.revenue.toDecimalPlaces(2).toString(),
    }));

    const peakHour = hourlyOrders.reduce<(typeof hourlyOrders)[number] | null>(
      (best, cur) =>
        cur.ordersCount > 0 && (!best || cur.ordersCount > best.ordersCount)
          ? cur
          : best,
      null,
    );

    const averageOrderValue =
      activeOrderCount > 0
        ? activeOrderRevenue.div(activeOrderCount).toDecimalPlaces(2).toString()
        : '0.00';

    return {
      range: {
        from: startDate.toISOString(),
        to: endDate.toISOString(),
      },
      totals: {
        totalBills: bills.length,
        totalSales: totalSales.toDecimalPlaces(2).toString(),
        paidAmount: paidAmount.toDecimalPlaces(2).toString(),
        outstandingAmount: outstandingAmount.toString(),
        taxCollected: taxCollected.toDecimalPlaces(2).toString(),
        serviceCharges: serviceCharges.toDecimalPlaces(2).toString(),
        discounts: discounts.toDecimalPlaces(2).toString(),
      },
      ordersSummary: {
        totalOrders: orders.length,
        activeOrders: activeOrderCount,
        averageOrderValue,
        peakHour,
      },
      hourlyOrders,
      orderStatusBreakdown: Array.from(statusMap.entries()).map(
        ([status, count]) => ({ status, count }),
      ),
      paymentMethodBreakdown: Array.from(methodMap.values()).map((m) => ({
        method: m.method,
        count: m.count,
        total: m.total.toDecimalPlaces(2).toString(),
      })),
      dailySales: Array.from(dailyMap.values()).map((d) => ({
        date: d.date,
        billsCount: d.billsCount,
        totalSales: d.totalSales.toDecimalPlaces(2).toString(),
        paidAmount: d.paidAmount.toDecimalPlaces(2).toString(),
      })),
    };
  }

  private formatHourLabel(hour: number): string {
    if (hour === 0) return '12 AM';
    if (hour < 12) return `${hour} AM`;
    if (hour === 12) return '12 PM';
    return `${hour - 12} PM`;
  }

  private startOfToday(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  private endOfToday(): Date {
    const d = new Date();
    d.setUTCHours(23, 59, 59, 999);
    return d;
  }

  private parseStartDate(input: string): Date {
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException('Invalid from date');
    }
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  private parseEndDate(input: string): Date {
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException('Invalid to date');
    }
    d.setUTCHours(23, 59, 59, 999);
    return d;
  }
}
