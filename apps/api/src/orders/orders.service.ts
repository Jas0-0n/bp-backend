import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OrderStatus, PriceStatus, Prisma } from '@prisma/client';
import type {
  CreateOrderInput,
  OrderDto,
  OrderItemDto,
  OrderItemInput,
  PaginatedOrdersResponse,
  UpdateOrderInput,
} from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

const ORDER_INCLUDE = {
  store: true,
  items: {
    orderBy: { lineIndex: 'asc' as const },
    include: {
      product: {
        include: {
          category: true,
        },
      },
    },
  },
} satisfies Prisma.OrderInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

const parseOptionalDate = (value: string | null | undefined): Date | null => {
  if (!value?.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`無效的日期格式：${value}`);
  }
  return parsed;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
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

  mapOrder(row: OrderWithRelations, breadcrumbs: Map<string, string>): OrderDto {
    const items: OrderItemDto[] = row.items.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      lineIndex: item.lineIndex,
      extractedSkuCode: item.extractedSkuCode,
      productId: item.productId,
      product: item.product
        ? {
            id: item.product.id,
            skuCode: item.product.skuCode,
            name: item.product.name,
            brand: item.product.brand,
            categoryId: item.product.categoryId,
            category: item.product.category
              ? {
                  ...item.product.category,
                  breadcrumb: breadcrumbs.get(item.product.category.id),
                  createdAt: item.product.category.createdAt.toISOString(),
                  updatedAt: item.product.category.updatedAt.toISOString(),
                }
              : null,
            categoryBreadcrumb: item.product.categoryId
              ? (breadcrumbs.get(item.product.categoryId) ?? null)
              : null,
            defaultPrice: Number(item.product.defaultPrice),
            costPrice: item.product.costPrice !== null ? Number(item.product.costPrice) : null,
            unit: item.product.unit,
            imageKey: item.product.imageKey,
            imageUrl: this.storage.buildPublicApiUrl(item.product.imageKey),
            hktvAliases: item.product.hktvAliases,
            notes: item.product.notes,
            isActive: item.product.isActive,
            createdAt: item.product.createdAt.toISOString(),
            updatedAt: item.product.updatedAt.toISOString(),
          }
        : null,
      rawName: item.rawName,
      quantity: item.quantity,
      unitPrice: item.unitPrice !== null ? Number(item.unitPrice) : null,
      costPrice: item.costPrice !== null ? Number(item.costPrice) : null,
      subtotal: item.subtotal !== null ? Number(item.subtotal) : null,
    }));

    const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);
    const unmatchedItemCount = items.filter((i) => !i.productId || i.unitPrice === null).length;

    const itemsWithCost = items.filter((i) => i.costPrice !== null);
    const estimatedCostTotal =
      itemsWithCost.length > 0
        ? roundMoney(itemsWithCost.reduce((sum, i) => sum + (i.costPrice ?? 0) * i.quantity, 0))
        : null;

    const totalAmount = row.totalAmount !== null ? Number(row.totalAmount) : null;
    const estimatedProfit =
      totalAmount !== null && estimatedCostTotal !== null
        ? roundMoney(totalAmount - estimatedCostTotal)
        : null;

    return {
      id: row.id,
      orderNo: row.orderNo,
      storeId: row.storeId,
      store: row.store
        ? {
            ...row.store,
            createdAt: row.store.createdAt.toISOString(),
            updatedAt: row.store.updatedAt.toISOString(),
          }
        : null,
      status: row.status,
      waybillNo: row.waybillNo,
      deliveryCode: row.deliveryCode,
      routeCode: row.routeCode,
      packingColor: row.packingColor,
      handlingTag: row.handlingTag,
      customerName: row.customerName,
      shippingAddress: row.shippingAddress,
      deliveryDistrict: row.deliveryDistrict,
      sortingZone: row.sortingZone,
      pickupDate: row.pickupDate ? row.pickupDate.toISOString() : null,
      pickupBatch: row.pickupBatch,
      deliveryDate: row.deliveryDate ? row.deliveryDate.toISOString() : null,
      deliveryTimeSlot: row.deliveryTimeSlot,
      orderDate: row.orderDate ? row.orderDate.toISOString() : null,
      shippingFee: Number(row.shippingFee),
      discount: Number(row.discount),
      totalAmount,
      priceStatus: row.priceStatus,
      pdfKey: row.pdfKey,
      pdfFilename: row.pdfFilename,
      pdfUrl: this.storage.buildPublicApiUrl(row.pdfKey),
      notes: row.notes,
      items,
      itemCount: items.length,
      totalQuantity,
      estimatedCostTotal,
      estimatedProfit,
      unmatchedItemCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async prepareResolvedItems(
    rawItems: OrderItemInput[],
    shippingFee: number,
    discount: number,
    explicitTotal: number | null | undefined,
    explicitPriceStatus: PriceStatus | undefined,
  ) {
    const requestedProductIds = rawItems
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));
    const requestedSkuCodes = rawItems
      .filter((i) => !i.productId && i.extractedSkuCode)
      .map((i) => i.extractedSkuCode!.trim());

    const products = await this.prisma.product.findMany({
      where: {
        OR: [
          ...(requestedProductIds.length > 0 ? [{ id: { in: requestedProductIds } }] : []),
          ...(requestedSkuCodes.length > 0 ? [{ skuCode: { in: requestedSkuCodes } }] : []),
        ],
      },
    });

    const byId = new Map(products.map((p) => [p.id, p]));
    const bySku = new Map(products.map((p) => [p.skuCode.toLowerCase(), p]));

    const resolvedItems = rawItems.map((item, idx) => {
      const matchedProduct = item.productId
        ? byId.get(item.productId)
        : item.extractedSkuCode
          ? bySku.get(item.extractedSkuCode.trim().toLowerCase())
          : undefined;

      const unitPrice =
        item.unitPrice !== undefined && item.unitPrice !== null
          ? Number(item.unitPrice)
          : matchedProduct
            ? Number(matchedProduct.defaultPrice)
            : null;

      const costPrice =
        item.costPrice !== undefined && item.costPrice !== null
          ? Number(item.costPrice)
          : matchedProduct && matchedProduct.costPrice !== null
            ? Number(matchedProduct.costPrice)
            : null;

      const subtotal = unitPrice !== null ? roundMoney(unitPrice * item.quantity) : null;

      return {
        lineIndex: item.lineIndex ?? idx + 1,
        extractedSkuCode: item.extractedSkuCode?.trim() || matchedProduct?.skuCode || null,
        productId: matchedProduct?.id ?? null,
        rawName: item.rawName?.trim() || matchedProduct?.name || null,
        quantity: item.quantity,
        unitPrice,
        costPrice,
        subtotal,
      };
    });

    const pricedCount = resolvedItems.filter((i) => i.unitPrice !== null).length;
    const computedPriceStatus: PriceStatus =
      explicitPriceStatus === 'CONFIRMED'
        ? 'CONFIRMED'
        : pricedCount === 0
          ? 'UNMATCHED'
          : pricedCount === resolvedItems.length
            ? 'MATCHED'
            : 'PARTIAL';

    let computedTotal: number | null;
    if (explicitTotal !== undefined && explicitTotal !== null) {
      computedTotal = roundMoney(explicitTotal);
    } else if (pricedCount > 0) {
      const itemsSum = resolvedItems.reduce((sum, i) => sum + (i.subtotal ?? 0), 0);
      computedTotal = roundMoney(Math.max(0, itemsSum + shippingFee - discount));
    } else {
      computedTotal = null;
    }

    return {
      resolvedItems,
      computedPriceStatus,
      computedTotal,
    };
  }

  async findAll(params: {
    search?: string;
    status?: OrderStatus;
    priceStatus?: PriceStatus;
    storeId?: string;
    hasPdf?: string;
    dateField?: 'deliveryDate' | 'pickupDate' | 'createdAt';
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedOrdersResponse> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));

    const where: Prisma.OrderWhereInput = {};

    if (params.status) where.status = params.status;
    if (params.priceStatus) where.priceStatus = params.priceStatus;
    if (params.storeId) where.storeId = params.storeId;

    if (params.hasPdf === 'true') {
      where.pdfKey = { not: null };
    } else if (params.hasPdf === 'false') {
      where.pdfKey = null;
    }

    const fromDate = parseOptionalDate(params.dateFrom);
    const toDate = parseOptionalDate(params.dateTo);
    if (fromDate || toDate) {
      const range: Prisma.DateTimeNullableFilter = {};
      if (fromDate) range.gte = fromDate;
      if (toDate) {
        const endOfDay = new Date(toDate);
        endOfDay.setHours(23, 59, 59, 999);
        range.lte = endOfDay;
      }

      const field = params.dateField ?? 'deliveryDate';
      if (field === 'pickupDate') {
        where.pickupDate = range;
      } else if (field === 'createdAt') {
        where.createdAt = {
          gte: range.gte ?? undefined,
          lte: range.lte ?? undefined,
        };
      } else {
        where.deliveryDate = range;
      }
    }

    const q = params.search?.trim();
    if (q) {
      where.OR = [
        { orderNo: { contains: q, mode: 'insensitive' } },
        { waybillNo: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { shippingAddress: { contains: q, mode: 'insensitive' } },
        { deliveryDistrict: { contains: q, mode: 'insensitive' } },
        { routeCode: { contains: q, mode: 'insensitive' } },
        {
          items: {
            some: {
              OR: [
                { extractedSkuCode: { contains: q, mode: 'insensitive' } },
                { rawName: { contains: q, mode: 'insensitive' } },
                { product: { skuCode: { contains: q, mode: 'insensitive' } } },
                { product: { name: { contains: q, mode: 'insensitive' } } },
              ],
            },
          },
        },
      ];
    }

    const [rows, total, breadcrumbs] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
      this.buildCategoryBreadcrumbMap(),
    ]);

    return {
      items: rows.map((row) => this.mapOrder(row, breadcrumbs)),
      total,
      page,
      pageSize,
    };
  }

  async findOne(id: string): Promise<OrderDto> {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    if (!row) {
      throw new NotFoundException('找不到指定的訂單');
    }
    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(row, breadcrumbs);
  }

  async create(input: CreateOrderInput): Promise<OrderDto> {
    const existingOrder = await this.prisma.order.findUnique({
      where: { orderNo: input.orderNo },
    });
    if (existingOrder) {
      throw new ConflictException(`訂單編號「${input.orderNo}」已存在`);
    }

    const normalizedWaybill = input.waybillNo?.trim() || null;
    if (normalizedWaybill) {
      const existingWaybill = await this.prisma.order.findUnique({
        where: { waybillNo: normalizedWaybill },
      });
      if (existingWaybill) {
        throw new ConflictException(`運單號碼「${normalizedWaybill}」已存在`);
      }
    }

    if (input.storeId) {
      const store = await this.prisma.store.findUnique({ where: { id: input.storeId } });
      if (!store) throw new BadRequestException('指定的商戶不存在');
    }

    const shippingFee = Number(input.shippingFee ?? 0);
    const discount = Number(input.discount ?? 0);

    const { resolvedItems, computedPriceStatus, computedTotal } = await this.prepareResolvedItems(
      input.items,
      shippingFee,
      discount,
      input.totalAmount,
      input.priceStatus,
    );

    const created = await this.prisma.order.create({
      data: {
        orderNo: input.orderNo,
        storeId: input.storeId || null,
        status: input.status ?? 'PENDING_PICKUP',
        waybillNo: normalizedWaybill,
        deliveryCode: input.deliveryCode || null,
        routeCode: input.routeCode || null,
        packingColor: input.packingColor || null,
        handlingTag: input.handlingTag || null,
        customerName: input.customerName || null,
        shippingAddress: input.shippingAddress || null,
        deliveryDistrict: input.deliveryDistrict || null,
        sortingZone: input.sortingZone || null,
        pickupDate: parseOptionalDate(input.pickupDate),
        pickupBatch: input.pickupBatch || null,
        deliveryDate: parseOptionalDate(input.deliveryDate),
        deliveryTimeSlot: input.deliveryTimeSlot || null,
        orderDate: parseOptionalDate(input.orderDate),
        shippingFee,
        discount,
        totalAmount: computedTotal,
        priceStatus: computedPriceStatus,
        notes: input.notes || null,
        items: {
          create: resolvedItems,
        },
      },
      include: ORDER_INCLUDE,
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(created, breadcrumbs);
  }

  async update(id: string, input: UpdateOrderInput): Promise<OrderDto> {
    const existing = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }

    if (input.orderNo && input.orderNo !== existing.orderNo) {
      const dupOrder = await this.prisma.order.findUnique({ where: { orderNo: input.orderNo } });
      if (dupOrder) {
        throw new ConflictException(`訂單編號「${input.orderNo}」已存在`);
      }
    }

    const nextWaybill =
      input.waybillNo !== undefined ? input.waybillNo?.trim() || null : existing.waybillNo;
    if (nextWaybill && nextWaybill !== existing.waybillNo) {
      const dupWaybill = await this.prisma.order.findUnique({ where: { waybillNo: nextWaybill } });
      if (dupWaybill) {
        throw new ConflictException(`運單號碼「${nextWaybill}」已存在`);
      }
    }

    if (input.storeId) {
      const store = await this.prisma.store.findUnique({ where: { id: input.storeId } });
      if (!store) throw new BadRequestException('指定的商戶不存在');
    }

    const shippingFee =
      input.shippingFee !== undefined ? Number(input.shippingFee) : Number(existing.shippingFee);
    const discount =
      input.discount !== undefined ? Number(input.discount) : Number(existing.discount);

    let nextTotalAmount: number | null | undefined = input.totalAmount;
    let nextPriceStatus: PriceStatus | undefined = input.priceStatus;
    let resolvedItemsToReplace:
      | Awaited<ReturnType<OrdersService['prepareResolvedItems']>>['resolvedItems']
      | null = null;

    if (input.items) {
      const resolved = await this.prepareResolvedItems(
        input.items,
        shippingFee,
        discount,
        input.totalAmount,
        input.priceStatus,
      );
      resolvedItemsToReplace = resolved.resolvedItems;
      nextTotalAmount = resolved.computedTotal;
      nextPriceStatus = resolved.computedPriceStatus;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (resolvedItemsToReplace) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
      }

      return tx.order.update({
        where: { id },
        data: {
          orderNo: input.orderNo,
          storeId: input.storeId !== undefined ? input.storeId || null : undefined,
          status: input.status,
          waybillNo: input.waybillNo !== undefined ? nextWaybill : undefined,
          deliveryCode: input.deliveryCode !== undefined ? input.deliveryCode || null : undefined,
          routeCode: input.routeCode !== undefined ? input.routeCode || null : undefined,
          packingColor: input.packingColor !== undefined ? input.packingColor || null : undefined,
          handlingTag: input.handlingTag !== undefined ? input.handlingTag || null : undefined,
          customerName: input.customerName !== undefined ? input.customerName || null : undefined,
          shippingAddress:
            input.shippingAddress !== undefined ? input.shippingAddress || null : undefined,
          deliveryDistrict:
            input.deliveryDistrict !== undefined ? input.deliveryDistrict || null : undefined,
          sortingZone: input.sortingZone !== undefined ? input.sortingZone || null : undefined,
          pickupDate:
            input.pickupDate !== undefined ? parseOptionalDate(input.pickupDate) : undefined,
          pickupBatch: input.pickupBatch !== undefined ? input.pickupBatch || null : undefined,
          deliveryDate:
            input.deliveryDate !== undefined ? parseOptionalDate(input.deliveryDate) : undefined,
          deliveryTimeSlot:
            input.deliveryTimeSlot !== undefined ? input.deliveryTimeSlot || null : undefined,
          orderDate: input.orderDate !== undefined ? parseOptionalDate(input.orderDate) : undefined,
          shippingFee,
          discount,
          totalAmount: nextTotalAmount,
          priceStatus: nextPriceStatus,
          notes: input.notes !== undefined ? input.notes || null : undefined,
          ...(resolvedItemsToReplace
            ? {
                items: {
                  create: resolvedItemsToReplace,
                },
              }
            : {}),
        },
        include: ORDER_INCLUDE,
      });
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(updated, breadcrumbs);
  }

  async updateStatus(id: string, status: OrderStatus): Promise<OrderDto> {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }
    const updated = await this.prisma.order.update({
      where: { id },
      data: { status },
      include: ORDER_INCLUDE,
    });
    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(updated, breadcrumbs);
  }

  async uploadPdf(id: string, file: Express.Multer.File): Promise<OrderDto> {
    if (!file) {
      throw new BadRequestException('請選擇要上傳的 PDF 檔案');
    }
    const isPdf =
      file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      throw new BadRequestException('僅支援上傳 PDF 格式檔案');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestException('PDF 檔案大小不可超過 15MB');
    }

    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }

    const safeOrderToken = existing.orderNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    const key = `orders/${safeOrderToken}-${Date.now()}.pdf`;
    await this.storage.upload(key, file.buffer, 'application/pdf');

    if (existing.pdfKey) {
      await this.storage.delete(existing.pdfKey);
    }

    // Decode UTF-8 original filename cleanly when multer parses latin1 headers
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        pdfKey: key,
        pdfFilename: originalName,
      },
      include: ORDER_INCLUDE,
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(updated, breadcrumbs);
  }

  async removePdf(id: string): Promise<OrderDto> {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }
    if (existing.pdfKey) {
      await this.storage.delete(existing.pdfKey);
    }
    const updated = await this.prisma.order.update({
      where: { id },
      data: { pdfKey: null, pdfFilename: null },
      include: ORDER_INCLUDE,
    });
    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapOrder(updated, breadcrumbs);
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }
    if (existing.pdfKey) {
      await this.storage.delete(existing.pdfKey);
    }
    await this.prisma.order.delete({ where: { id } });
    return { deleted: true };
  }
}
