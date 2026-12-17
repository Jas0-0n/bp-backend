import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  DashboardPeriod,
  DashboardSummaryDto,
  OrderStatus,
  RepeatAddressDto,
  TopSaleSkuDto,
} from '@hktvmall-oms/shared';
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

const normalizeKangxi = (value: string): string =>
  value.replace(/[\u2E80-\u2FDF\uF900-\uFAFF]/g, (ch) => ch.normalize('NFKC'));

const normalizeAddressKey = (address: string | null | undefined): string => {
  if (!address) return '';
  return address
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s,，.。\-_/\\()（）[\]【】:：、;；'"`]+/g, '')
    .trim();
};

const normalizeCustomerName = (name: string | null | undefined): string => {
  if (!name) return '';
  return name.normalize('NFKC').toLowerCase().replace(/\s+/g, '').trim();
};

const getPeriodCutoff = (period: DashboardPeriod): Date | null => {
  const now = new Date();
  if (period === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  if (period === 'month') {
    return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  }
  return null;
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
  ) {}

  private async buildCategoryBreadcrumbMap(): Promise<Map<string, string>> {
    const categories = await this.prisma.category.findMany({
      select: { id: true, name: true, parentId: true },
    });
    const byId = new Map(categories.map((c) => [c.id, c]));
    const breadcrumbs = new Map<string, string>();

    for (const cat of categories) {
      const names: string[] = [];
      let cur: (typeof categories)[number] | undefined = cat;
      let guard = 0;
      while (cur && guard < 10) {
        names.unshift(cur.name);
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        guard += 1;
      }
      breadcrumbs.set(cat.id, names.join(' > '));
    }

    return breadcrumbs;
  }

  async getSummary(period: DashboardPeriod = 'all'): Promise<DashboardSummaryDto> {
    const cutoff = getPeriodCutoff(period);
    const periodWhere: Prisma.OrderWhereInput = cutoff
      ? {
          OR: [
            { orderDate: { gte: cutoff } },
            { AND: [{ orderDate: null }, { pickupDate: { gte: cutoff } }] },
            { AND: [{ orderDate: null }, { pickupDate: null }, { createdAt: { gte: cutoff } }] },
          ],
        }
      : {};

    const [
      stores,
      categories,
      products,
      totalOrdersInDb,
      orderItemsCount,
      periodOrders,
      recentPage,
      breadcrumbs,
    ] = await Promise.all([
      this.prisma.store.count(),
      this.prisma.category.count(),
      this.prisma.product.count(),
      this.prisma.order.count(),
      this.prisma.orderItem.count(),
      this.prisma.order.findMany({
        where: periodWhere,
        select: {
          id: true,
          status: true,
          priceStatus: true,
          totalAmount: true,
          pdfKey: true,
          customerName: true,
          shippingAddress: true,
          deliveryDistrict: true,
          orderDate: true,
          pickupDate: true,
          deliveryDate: true,
          createdAt: true,
          items: {
            select: {
              extractedSkuCode: true,
              rawName: true,
              quantity: true,
              unitPrice: true,
              costPrice: true,
              subtotal: true,
              productId: true,
              product: {
                select: {
                  id: true,
                  skuCode: true,
                  name: true,
                  categoryId: true,
                },
              },
            },
          },
        },
      }),
      this.ordersService.findAll({ page: 1, pageSize: 5 }),
      this.buildCategoryBreadcrumbMap(),
    ]);

    const statusCounts = new Map<OrderStatus, number>(ALL_STATUSES.map((s) => [s, 0]));
    let pendingPickupOrders = 0;
    let totalUnitsSold = 0;
    let totalEstimatedRevenue = 0;
    let totalEstimatedCost = 0;
    let unmatchedOrdersCount = 0;
    let ordersWithPdfCount = 0;

    // Aggregators for Top Sale SKU & Address Repeat Purchase
    const skuMap = new Map<
      string,
      {
        skuKey: string;
        skuCode: string | null;
        productId: string | null;
        name: string;
        categoryBreadcrumb: string | null;
        totalQuantity: number;
        orderIds: Set<string>;
        estimatedRevenue: number;
        estimatedCost: number;
        hasPriceData: boolean;
        hasCostData: boolean;
      }
    >();

    const addressMap = new Map<
      string,
      {
        addressKey: string;
        displayAddress: string;
        deliveryDistrict: string | null;
        orderCount: number;
        customerNameCounts: Map<string, number>;
        customerDisplayNames: Map<string, string>;
        totalQuantity: number;
        totalEstimatedRevenue: number;
        lastOrderDate: Date | null;
        skuCounts: Map<string, number>;
      }
    >();

    for (const order of periodOrders) {
      statusCounts.set(order.status, (statusCounts.get(order.status) ?? 0) + 1);
      if (order.status === 'PENDING_PICKUP') pendingPickupOrders += 1;
      if (order.pdfKey) ordersWithPdfCount += 1;
      if (order.priceStatus === 'UNMATCHED' || order.priceStatus === 'PARTIAL') {
        unmatchedOrdersCount += 1;
      }

      const isActiveOrder = order.status !== 'CANCELLED' && order.status !== 'RETURNED';
      if (!isActiveOrder) continue;

      const orderRevenue = order.totalAmount !== null ? Number(order.totalAmount) : 0;
      totalEstimatedRevenue += orderRevenue;

      let orderUnits = 0;
      for (const item of order.items) {
        orderUnits += item.quantity;
        totalUnitsSold += item.quantity;

        if (item.costPrice !== null) {
          totalEstimatedCost += Number(item.costPrice) * item.quantity;
        }

        // Top Sale SKU aggregation (uses matched product SKU or parsed HKTV Mall SKU ID)
        const cleanSkuCode = item.product?.skuCode?.trim() || item.extractedSkuCode?.trim() || null;
        const displayName = normalizeKangxi(
          item.product?.name?.trim() || item.rawName?.trim() || cleanSkuCode || '未命名商品',
        );
        const skuKey = cleanSkuCode
          ? cleanSkuCode.toUpperCase()
          : `NAME:${displayName.normalize('NFKC').toLowerCase()}`;

        let entry = skuMap.get(skuKey);
        if (!entry) {
          entry = {
            skuKey,
            skuCode: cleanSkuCode,
            productId: item.product?.id ?? null,
            name: displayName,
            categoryBreadcrumb: item.product?.categoryId
              ? (breadcrumbs.get(item.product.categoryId) ?? null)
              : null,
            totalQuantity: 0,
            orderIds: new Set<string>(),
            estimatedRevenue: 0,
            estimatedCost: 0,
            hasPriceData: false,
            hasCostData: false,
          };
          skuMap.set(skuKey, entry);
        } else {
          // Prefer linked product metadata if a later order matched the catalog
          if (!entry.productId && item.product) {
            entry.productId = item.product.id;
            entry.name = item.product.name;
            entry.categoryBreadcrumb = item.product.categoryId
              ? (breadcrumbs.get(item.product.categoryId) ?? null)
              : null;
          }
          if (!entry.skuCode && cleanSkuCode) {
            entry.skuCode = cleanSkuCode;
          }
        }

        entry.totalQuantity += item.quantity;
        entry.orderIds.add(order.id);
        if (item.subtotal !== null) {
          entry.estimatedRevenue += Number(item.subtotal);
          entry.hasPriceData = true;
        } else if (item.unitPrice !== null) {
          entry.estimatedRevenue += Number(item.unitPrice) * item.quantity;
          entry.hasPriceData = true;
        }
        if (item.costPrice !== null) {
          entry.estimatedCost += Number(item.costPrice) * item.quantity;
          entry.hasCostData = true;
        }
      }

      // Address-based repeat purchase aggregation
      const addressKey = normalizeAddressKey(order.shippingAddress);
      if (addressKey) {
        const cleanDisplayAddress = normalizeKangxi(order.shippingAddress!.trim());
        const orderDate =
          order.orderDate ?? order.pickupDate ?? order.deliveryDate ?? order.createdAt;
        let addrEntry = addressMap.get(addressKey);
        if (!addrEntry) {
          addrEntry = {
            addressKey,
            displayAddress: cleanDisplayAddress,
            deliveryDistrict: order.deliveryDistrict ? normalizeKangxi(order.deliveryDistrict) : null,
            orderCount: 0,
            customerNameCounts: new Map<string, number>(),
            customerDisplayNames: new Map<string, string>(),
            totalQuantity: 0,
            totalEstimatedRevenue: 0,
            lastOrderDate: null,
            skuCounts: new Map<string, number>(),
          };
          addressMap.set(addressKey, addrEntry);
        } else {
          if (cleanDisplayAddress.length > addrEntry.displayAddress.length) {
            addrEntry.displayAddress = cleanDisplayAddress;
          }
          if (!addrEntry.deliveryDistrict && order.deliveryDistrict) {
            addrEntry.deliveryDistrict = normalizeKangxi(order.deliveryDistrict);
          }
        }

        addrEntry.orderCount += 1;
        addrEntry.totalQuantity += orderUnits;
        addrEntry.totalEstimatedRevenue += orderRevenue;
        if (!addrEntry.lastOrderDate || orderDate > addrEntry.lastOrderDate) {
          addrEntry.lastOrderDate = orderDate;
        }

        const normCustomer = normalizeCustomerName(order.customerName);
        if (normCustomer && order.customerName) {
          addrEntry.customerNameCounts.set(
            normCustomer,
            (addrEntry.customerNameCounts.get(normCustomer) ?? 0) + 1,
          );
          if (!addrEntry.customerDisplayNames.has(normCustomer)) {
            addrEntry.customerDisplayNames.set(normCustomer, normalizeKangxi(order.customerName.trim()));
          }
        }

        for (const item of order.items) {
          const skuLabel =
            item.product?.skuCode?.trim() ||
            item.extractedSkuCode?.trim() ||
            normalizeKangxi(item.product?.name?.trim() || item.rawName?.trim() || '');
          if (skuLabel) {
            addrEntry.skuCounts.set(skuLabel, (addrEntry.skuCounts.get(skuLabel) ?? 0) + item.quantity);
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

    const topSkus: TopSaleSkuDto[] = Array.from(skuMap.values())
      .map((entry) => {
        const revenue = roundMoney(entry.estimatedRevenue);
        const cost = roundMoney(entry.estimatedCost);
        return {
          skuKey: entry.skuKey,
          skuCode: entry.skuCode,
          productId: entry.productId,
          name: entry.name,
          categoryBreadcrumb: entry.categoryBreadcrumb,
          totalQuantity: entry.totalQuantity,
          orderCount: entry.orderIds.size,
          estimatedRevenue: revenue,
          estimatedProfit: entry.hasPriceData && entry.hasCostData ? roundMoney(revenue - cost) : null,
          hasPriceData: entry.hasPriceData,
        };
      })
      .sort(
        (a, b) =>
          b.totalQuantity - a.totalQuantity ||
          b.orderCount - a.orderCount ||
          b.estimatedRevenue - a.estimatedRevenue,
      )
      .slice(0, 10);

    const uniqueAddressesCount = addressMap.size;
    const allRepeatAddresses = Array.from(addressMap.values()).filter((a) => a.orderCount >= 2);
    const repeatAddressesCount = allRepeatAddresses.length;
    const repeatOrdersCount = allRepeatAddresses.reduce((sum, a) => sum + a.orderCount, 0);
    const repeatAddressRatePct =
      uniqueAddressesCount > 0
        ? Math.round((repeatAddressesCount / uniqueAddressesCount) * 1000) / 10
        : null;

    const repeatAddresses: RepeatAddressDto[] = allRepeatAddresses
      .map((entry) => {
        const sameCustomerRepeat = Array.from(entry.customerNameCounts.values()).some(
          (cnt) => cnt >= 2,
        );
        const topSkusForAddr = Array.from(entry.skuCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([label]) => label);

        return {
          addressKey: entry.addressKey,
          displayAddress: entry.displayAddress,
          deliveryDistrict: entry.deliveryDistrict,
          orderCount: entry.orderCount,
          sameCustomerRepeat,
          customerNames: Array.from(entry.customerDisplayNames.values()),
          totalQuantity: entry.totalQuantity,
          totalEstimatedRevenue: roundMoney(entry.totalEstimatedRevenue),
          lastOrderDate: entry.lastOrderDate ? entry.lastOrderDate.toISOString() : null,
          topSkus: topSkusForAddr,
        };
      })
      .sort((a, b) => {
        if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
        const aTime = a.lastOrderDate ? new Date(a.lastOrderDate).getTime() : 0;
        const bTime = b.lastOrderDate ? new Date(b.lastOrderDate).getTime() : 0;
        return bTime - aTime;
      })
      .slice(0, 15);

    return {
      period,
      counts: {
        stores,
        categories,
        products,
        orders: totalOrdersInDb,
        orderItems: orderItemsCount,
      },
      metrics: {
        totalOrders: periodOrders.length,
        totalUnitsSold,
        pendingPickupOrders,
        totalEstimatedRevenue,
        totalEstimatedCost,
        totalEstimatedProfit,
        profitMarginPct,
        unmatchedOrdersCount,
        ordersWithPdfCount,
        uniqueAddressesCount,
        repeatAddressesCount,
        repeatOrdersCount,
        repeatAddressRatePct,
      },
      statusBreakdown: ALL_STATUSES.map((status) => ({
        status,
        count: statusCounts.get(status) ?? 0,
      })),
      topSkus,
      repeatAddresses,
      recentOrders: recentPage.items,
    };
  }
}
