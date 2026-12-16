import { Injectable } from '@nestjs/common';
import type { DashboardSummaryDto, OrderStatus } from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersService } from '../orders/orders.service';

const ALL_STATUSES: OrderStatus[] = [
  'PENDING_PICKUP',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
];

const roundMoney = (val: number): number => Math.round(val * 100) / 100;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
  ) {}

  async getSummary(): Promise<DashboardSummaryDto> {
    const [stores, categories, products, ordersCount, orderItemsCount, allOrders, recentPage] =
      await Promise.all([
        this.prisma.store.count(),
        this.prisma.category.count(),
        this.prisma.product.count(),
        this.prisma.order.count(),
        this.prisma.orderItem.count(),
        this.prisma.order.findMany({
          select: {
            status: true,
            priceStatus: true,
            totalAmount: true,
            pdfKey: true,
            items: {
              select: {
                quantity: true,
                costPrice: true,
              },
            },
          },
        }),
        this.ordersService.findAll({ page: 1, pageSize: 5 }),
      ]);

    const statusCounts = new Map<OrderStatus, number>(ALL_STATUSES.map((s) => [s, 0]));
    let pendingPickupOrders = 0;
    let totalEstimatedRevenue = 0;
    let totalEstimatedCost = 0;
    let unmatchedOrdersCount = 0;
    let ordersWithPdfCount = 0;

    for (const order of allOrders) {
      statusCounts.set(order.status, (statusCounts.get(order.status) ?? 0) + 1);
      if (order.status === 'PENDING_PICKUP') pendingPickupOrders += 1;
      if (order.pdfKey) ordersWithPdfCount += 1;
      if (order.priceStatus === 'UNMATCHED' || order.priceStatus === 'PARTIAL') {
        unmatchedOrdersCount += 1;
      }

      const isActiveRevenue = order.status !== 'CANCELLED' && order.status !== 'RETURNED';
      if (isActiveRevenue) {
        if (order.totalAmount !== null) {
          totalEstimatedRevenue += Number(order.totalAmount);
        }
        for (const item of order.items) {
          if (item.costPrice !== null) {
            totalEstimatedCost += Number(item.costPrice) * item.quantity;
          }
        }
      }
    }

    totalEstimatedRevenue = roundMoney(totalEstimatedRevenue);
    totalEstimatedCost = roundMoney(totalEstimatedCost);
    const totalEstimatedProfit = roundMoney(totalEstimatedRevenue - totalEstimatedCost);
    const profitMarginPct =
      totalEstimatedRevenue > 0
        ? Math.round((totalEstimatedProfit / totalEstimatedRevenue) * 1000) / 10
        : null;

    return {
      counts: {
        stores,
        categories,
        products,
        orders: ordersCount,
        orderItems: orderItemsCount,
      },
      metrics: {
        totalOrders: ordersCount,
        pendingPickupOrders,
        totalEstimatedRevenue,
        totalEstimatedCost,
        totalEstimatedProfit,
        profitMarginPct,
        unmatchedOrdersCount,
        ordersWithPdfCount,
      },
      statusBreakdown: ALL_STATUSES.map((status) => ({
        status,
        count: statusCounts.get(status) ?? 0,
      })),
      recentOrders: recentPage.items,
    };
  }
}
