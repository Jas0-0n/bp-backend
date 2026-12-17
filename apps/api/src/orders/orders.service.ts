import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OrderStatus, PriceStatus, Prisma } from '@prisma/client';
import {
  deriveOrderDateFromOrderNo,
  type CreateOrderInput,
  type OrderDto,
  type OrderItemDto,
  type OrderItemInput,
  type PaginatedOrdersResponse,
  type ParsedWaybillDto,
  type ParsedWaybillItemDto,
  type ProductDto,
  type RematchResultDto,
  type SkuMatchType,
  type UpdateOrderInput,
} from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { parseHktvWaybillPdf } from './waybill-pdf.parser';
import { parseHktvWaybillImage, type VisionApiConfig } from './waybill-image.parser';

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

const IMAGE_EXT_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const detectWaybillFile = (
  filename: string,
  mimetype?: string,
): { kind: 'pdf' | 'image'; ext: string; contentType: string } | null => {
  const lower = filename.toLowerCase();
  const mime = (mimetype ?? '').toLowerCase();
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
    return { kind: 'pdf', ext: '.pdf', contentType: 'application/pdf' };
  }
  for (const [ext, expectedMime] of Object.entries(IMAGE_EXT_MIME)) {
    if (lower.endsWith(ext) || mime === expectedMime) {
      return { kind: 'image', ext: ext === '.jpeg' ? '.jpg' : ext, contentType: expectedMime };
    }
  }
  return null;
};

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
type ProductWithCategory = Prisma.ProductGetPayload<{ include: { category: true } }>;

const parseOptionalDate = (value: string | null | undefined): Date | null => {
  if (!value?.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`無效的日期格式：${value}`);
  }
  return parsed;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const normalizeForMatch = (value: string): string =>
  value.toLowerCase().replace(/[\s\-_()（）[\]【】/\\.,，。]+/g, '');

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
  ) {}

  private getVisionConfig(): VisionApiConfig {
    return {
      baseUrl: this.config.get<string>('VISION_API_BASE_URL'),
      apiKey: this.config.get<string>('VISION_API_KEY'),
      model: this.config.get<string>('VISION_MODEL'),
    };
  }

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

  private mapProductDto(
    product: ProductWithCategory,
    breadcrumbs: Map<string, string>,
  ): ProductDto {
    return {
      id: product.id,
      skuCode: product.skuCode,
      name: product.name,
      brand: product.brand,
      categoryId: product.categoryId,
      category: product.category
        ? {
            ...product.category,
            breadcrumb: breadcrumbs.get(product.category.id),
            createdAt: product.category.createdAt.toISOString(),
            updatedAt: product.category.updatedAt.toISOString(),
          }
        : null,
      categoryBreadcrumb: product.categoryId ? (breadcrumbs.get(product.categoryId) ?? null) : null,
      defaultPrice: Number(product.defaultPrice),
      costPrice: product.costPrice !== null ? Number(product.costPrice) : null,
      unit: product.unit,
      imageKey: product.imageKey,
      imageUrl: this.storage.buildPublicApiUrl(product.imageKey),
      hktvAliases: product.hktvAliases,
      notes: product.notes,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }

  private matchProductFromCatalog(
    products: ProductWithCategory[],
    extractedSkuCode: string | null | undefined,
    rawName: string | null | undefined,
  ): { product: ProductWithCategory | null; matchType: SkuMatchType } {
    const cleanSku = extractedSkuCode?.trim().toLowerCase() ?? '';
    const cleanName = rawName?.trim() ?? '';
    const fullWithPrefix = cleanSku && cleanName ? `(${extractedSkuCode!.trim()})${cleanName}` : cleanName;
    const normName = normalizeForMatch(cleanName);
    const normFull = normalizeForMatch(fullWithPrefix);

    // Tier 1: Exact SKU code match
    if (cleanSku) {
      const exact = products.find((p) => p.skuCode.trim().toLowerCase() === cleanSku);
      if (exact) return { product: exact, matchType: 'EXACT_SKU' };
    }

    // Tier 2: Alias match (exact or containment against hktvAliases)
    if (normName) {
      for (const product of products) {
        for (const alias of product.hktvAliases) {
          const normAlias = normalizeForMatch(alias);
          if (!normAlias) continue;
          if (
            normAlias === normName ||
            normAlias === normFull ||
            (normAlias.length >= 4 && (normName.includes(normAlias) || normFull.includes(normAlias))) ||
            (normName.length >= 4 && normAlias.includes(normName))
          ) {
            return { product, matchType: 'ALIAS' };
          }
        }
      }
    }

    // Tier 3: Product name containment fallback
    if (normName.length >= 4) {
      const byName = products.find((p) => {
        const normProdName = normalizeForMatch(p.name);
        return (
          normProdName.length >= 4 &&
          (normName.includes(normProdName) || normProdName.includes(normName))
        );
      });
      if (byName) return { product: byName, matchType: 'NAME' };
    }

    return { product: null, matchType: 'UNMATCHED' };
  }

  mapOrder(row: OrderWithRelations, breadcrumbs: Map<string, string>): OrderDto {
    const items: OrderItemDto[] = row.items.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      lineIndex: item.lineIndex,
      extractedSkuCode: item.extractedSkuCode,
      productId: item.productId,
      product: item.product ? this.mapProductDto(item.product, breadcrumbs) : null,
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

  async parsePdf(file: Express.Multer.File): Promise<ParsedWaybillDto> {
    if (!file) {
      throw new BadRequestException('請選擇要解析的運單 PDF 或圖片檔案');
    }
    const detected = detectWaybillFile(file.originalname, file.mimetype);
    if (!detected) {
      throw new BadRequestException('僅支援解析 PDF 或圖片（JPG / PNG / WebP）格式檔案');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestException('檔案大小不可超過 15MB');
    }

    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const raw =
      detected.kind === 'image'
        ? await parseHktvWaybillImage(file.buffer, detected.contentType, this.getVisionConfig())
        : await parseHktvWaybillPdf(file.buffer);

    const [stores, products, breadcrumbs, existingOrder] = await Promise.all([
      this.prisma.store.findMany({ where: { isActive: true } }),
      this.prisma.product.findMany({
        include: { category: true },
        orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
      }),
      this.buildCategoryBreadcrumbMap(),
      raw.orderNo
        ? this.prisma.order.findUnique({
            where: { orderNo: raw.orderNo },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    const matchedStore =
      (raw.merchantCode
        ? stores.find((s) => s.merchantCode.toLowerCase() === raw.merchantCode!.toLowerCase())
        : undefined) ??
      (raw.storeName
        ? stores.find((s) => s.name.toLowerCase().includes(raw.storeName!.toLowerCase()))
        : undefined) ??
      null;

    const warnings = [...raw.warnings];
    if (existingOrder && raw.orderNo) {
      warnings.unshift(`系統內已存在訂單編號 ${raw.orderNo}，請確認是否重複匯入。`);
    }

    const items: ParsedWaybillItemDto[] = raw.items.map((item) => {
      const { product, matchType } = this.matchProductFromCatalog(
        products,
        item.extractedSkuCode,
        item.rawName,
      );
      return {
        lineIndex: item.lineIndex,
        extractedSkuCode: item.extractedSkuCode,
        rawName: item.rawName,
        quantity: item.quantity,
        matchType,
        productId: product?.id ?? null,
        product: product ? this.mapProductDto(product, breadcrumbs) : null,
        unitPrice: product ? Number(product.defaultPrice) : null,
        costPrice: product && product.costPrice !== null ? Number(product.costPrice) : null,
      };
    });

    const rawExtractedData: Record<string, unknown> = {
      parserVersion:
        detected.kind === 'image' ? 'hktvmall-waybill-vision-v1' : 'hktvmall-waybill-v2',
      parsedAt: new Date().toISOString(),
      filename: originalName,
      pageCount: raw.pageCount,
      orderNo: raw.orderNo,
      waybillNo: raw.waybillNo,
      merchantCode: raw.merchantCode,
      storeName: raw.storeName,
      deliveryCode: raw.deliveryCode,
      routeCode: raw.routeCode,
      packingColor: raw.packingColor,
      handlingTag: raw.handlingTag,
      customerName: raw.customerName,
      shippingAddress: raw.shippingAddress,
      deliveryDistrict: raw.deliveryDistrict,
      sortingZone: raw.sortingZone,
      pickupDate: raw.pickupDate,
      pickupBatch: raw.pickupBatch,
      deliveryDate: raw.deliveryDate,
      deliveryTimeSlot: raw.deliveryTimeSlot,
      orderDate: raw.orderDate,
      items: raw.items,
    };

    return {
      filename: originalName,
      pageCount: raw.pageCount,
      orderNo: raw.orderNo,
      duplicateOrderId: existingOrder?.id ?? null,
      waybillNo: raw.waybillNo,
      merchantCode: raw.merchantCode,
      storeName: raw.storeName,
      matchedStoreId: matchedStore?.id ?? null,
      deliveryCode: raw.deliveryCode,
      routeCode: raw.routeCode,
      packingColor: raw.packingColor,
      handlingTag: raw.handlingTag,
      customerName: raw.customerName,
      shippingAddress: raw.shippingAddress,
      deliveryDistrict: raw.deliveryDistrict,
      sortingZone: raw.sortingZone,
      pickupDate: raw.pickupDate,
      pickupBatch: raw.pickupBatch,
      deliveryDate: raw.deliveryDate,
      deliveryTimeSlot: raw.deliveryTimeSlot,
      orderDate: raw.orderDate,
      items,
      warnings,
      rawTextPreview: raw.rawTextPreview,
      rawExtractedData,
    };
  }

  private async learnAliasesFromItems(
    items: Array<{ productId: string | null; extractedSkuCode: string | null; rawName: string | null }>,
  ): Promise<void> {
    const candidates = items.filter((i) => i.productId && i.rawName?.trim());
    if (candidates.length === 0) return;

    const productIds = Array.from(new Set(candidates.map((c) => c.productId!)));
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, skuCode: true, name: true, hktvAliases: true },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    for (const item of candidates) {
      const prod = byId.get(item.productId!);
      if (!prod) continue;
      const rawName = item.rawName!.trim();
      if (normalizeForMatch(rawName) === normalizeForMatch(prod.name)) continue;
      if (prod.hktvAliases.some((a) => normalizeForMatch(a) === normalizeForMatch(rawName))) {
        continue;
      }

      const nextAliases = [...prod.hktvAliases, rawName];
      prod.hktvAliases = nextAliases;
      await this.prisma.product.update({
        where: { id: prod.id },
        data: { hktvAliases: nextAliases },
      });
    }
  }

  async rematchUnmatched(orderId?: string): Promise<RematchResultDto> {
    const [products, targetOrders] = await Promise.all([
      this.prisma.product.findMany({
        include: { category: true },
        orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
      }),
      this.prisma.order.findMany({
        where: {
          ...(orderId ? { id: orderId } : {}),
          items: { some: { productId: null } },
        },
        include: { items: true },
      }),
    ]);

    if (orderId && targetOrders.length === 0) {
      const exists = await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
      if (!exists) throw new NotFoundException('找不到指定的訂單');
    }

    let matchedItemsCount = 0;
    let updatedOrdersCount = 0;

    for (const order of targetOrders) {
      let orderChanged = false;
      const updatedItemsState = order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice !== null ? Number(item.unitPrice) : null,
        costPrice: item.costPrice !== null ? Number(item.costPrice) : null,
        subtotal: item.subtotal !== null ? Number(item.subtotal) : null,
        changed: false,
      }));

      for (let i = 0; i < order.items.length; i += 1) {
        const item = order.items[i];
        if (item.productId) continue;

        const { product } = this.matchProductFromCatalog(
          products,
          item.extractedSkuCode,
          item.rawName,
        );
        if (!product) continue;

        const state = updatedItemsState[i];
        state.productId = product.id;
        if (state.unitPrice === null) state.unitPrice = Number(product.defaultPrice);
        if (state.costPrice === null && product.costPrice !== null) {
          state.costPrice = Number(product.costPrice);
        }
        state.subtotal = state.unitPrice !== null ? roundMoney(state.unitPrice * state.quantity) : null;
        state.changed = true;
        orderChanged = true;
        matchedItemsCount += 1;
      }

      if (!orderChanged) continue;

      const pricedCount = updatedItemsState.filter((i) => i.unitPrice !== null).length;
      const nextPriceStatus: PriceStatus =
        order.priceStatus === 'CONFIRMED'
          ? 'CONFIRMED'
          : pricedCount === 0
            ? 'UNMATCHED'
            : pricedCount === updatedItemsState.length
              ? 'MATCHED'
              : 'PARTIAL';

      const itemsSum = updatedItemsState.reduce((sum, i) => sum + (i.subtotal ?? 0), 0);
      const nextTotal =
        pricedCount > 0
          ? roundMoney(Math.max(0, itemsSum + Number(order.shippingFee) - Number(order.discount)))
          : null;

      await this.prisma.$transaction(async (tx) => {
        for (const state of updatedItemsState) {
          if (!state.changed) continue;
          await tx.orderItem.update({
            where: { id: state.id },
            data: {
              productId: state.productId,
              unitPrice: state.unitPrice,
              costPrice: state.costPrice,
              subtotal: state.subtotal,
            },
          });
        }
        await tx.order.update({
          where: { id: order.id },
          data: {
            priceStatus: nextPriceStatus,
            totalAmount: nextTotal,
          },
        });
      });

      updatedOrdersCount += 1;
    }

    const remainingUnmatchedItems = await this.prisma.orderItem.count({
      where: {
        ...(orderId ? { orderId } : {}),
        productId: null,
      },
    });

    return {
      matchedItemsCount,
      updatedOrdersCount,
      remainingUnmatchedItems,
    };
  }

  private async prepareResolvedItems(
    rawItems: OrderItemInput[],
    shippingFee: number,
    discount: number,
    explicitTotal: number | null | undefined,
    explicitPriceStatus: PriceStatus | undefined,
  ) {
    const products = await this.prisma.product.findMany({
      include: { category: true },
      orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const resolvedItems = rawItems.map((item, idx) => {
      const matchedProduct = item.productId
        ? byId.get(item.productId)
        : this.matchProductFromCatalog(products, item.extractedSkuCode, item.rawName).product;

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
    dateField?: 'orderDate' | 'pickupDate' | 'deliveryDate' | 'createdAt';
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

      const field = params.dateField ?? 'orderDate';
      if (field === 'orderDate') {
        where.orderDate = range;
      } else if (field === 'pickupDate') {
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
        orderBy: [{ orderDate: 'desc' }, { pickupDate: 'desc' }, { createdAt: 'desc' }],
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
        orderDate:
          parseOptionalDate(input.orderDate) ??
          parseOptionalDate(deriveOrderDateFromOrderNo(input.orderNo)),
        shippingFee,
        discount,
        totalAmount: computedTotal,
        priceStatus: computedPriceStatus,
        rawExtractedData: (input.rawExtractedData ?? undefined) as Prisma.InputJsonValue | undefined,
        notes: input.notes || null,
        items: {
          create: resolvedItems,
        },
      },
      include: ORDER_INCLUDE,
    });

    if (input.rememberAliases) {
      await this.learnAliasesFromItems(resolvedItems);
    }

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
          orderDate:
            input.orderDate !== undefined
              ? parseOptionalDate(input.orderDate)
              : input.orderNo && !existing.orderDate
                ? parseOptionalDate(deriveOrderDateFromOrderNo(input.orderNo))
                : undefined,
          shippingFee,
          discount,
          totalAmount: nextTotalAmount,
          priceStatus: nextPriceStatus,
          rawExtractedData:
            input.rawExtractedData !== undefined
              ? ((input.rawExtractedData ?? undefined) as Prisma.InputJsonValue | undefined)
              : undefined,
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

    if (input.rememberAliases && resolvedItemsToReplace) {
      await this.learnAliasesFromItems(resolvedItemsToReplace);
    }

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
      throw new BadRequestException('請選擇要上傳的 PDF 或圖片檔案');
    }
    const detected = detectWaybillFile(file.originalname, file.mimetype);
    if (!detected) {
      throw new BadRequestException('僅支援上傳 PDF 或圖片（JPG / PNG / WebP）格式檔案');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestException('檔案大小不可超過 15MB');
    }

    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }

    const safeOrderToken = existing.orderNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    const key = `orders/${safeOrderToken}-${Date.now()}${detected.ext}`;
    await this.storage.upload(key, file.buffer, detected.contentType);

    if (existing.pdfKey) {
      await this.storage.delete(existing.pdfKey);
    }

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

  async reparsePdf(id: string): Promise<OrderDto> {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的訂單');
    }
    if (!existing.pdfKey) {
      throw new BadRequestException('此訂單尚未上傳 PDF 附件，無法重新解析');
    }

    const { stream, contentType } = await this.storage.getStream(existing.pdfKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    const buffer = Buffer.concat(chunks);

    const detected = detectWaybillFile(
      existing.pdfFilename ?? existing.pdfKey,
      contentType,
    );
    const raw =
      detected?.kind === 'image'
        ? await parseHktvWaybillImage(buffer, detected.contentType, this.getVisionConfig())
        : await parseHktvWaybillPdf(buffer);
    if (raw.items.length === 0) {
      throw new BadRequestException('未能從此檔案擷取商品明細，已保留原有訂單資料');
    }

    let nextStoreId = existing.storeId;
    if (!nextStoreId && (raw.merchantCode || raw.storeName)) {
      const stores = await this.prisma.store.findMany({ where: { isActive: true } });
      const matchedStore =
        (raw.merchantCode
          ? stores.find((s) => s.merchantCode.toLowerCase() === raw.merchantCode!.toLowerCase())
          : undefined) ??
        (raw.storeName
          ? stores.find((s) => s.name.toLowerCase().includes(raw.storeName!.toLowerCase()))
          : undefined);
      if (matchedStore) nextStoreId = matchedStore.id;
    }

    let nextWaybillNo = existing.waybillNo;
    if (raw.waybillNo && raw.waybillNo !== existing.waybillNo) {
      const dupWaybill = await this.prisma.order.findUnique({
        where: { waybillNo: raw.waybillNo },
        select: { id: true },
      });
      if (!dupWaybill) nextWaybillNo = raw.waybillNo;
    }

    const shippingFee = Number(existing.shippingFee);
    const discount = Number(existing.discount);
    const { resolvedItems, computedPriceStatus, computedTotal } = await this.prepareResolvedItems(
      raw.items.map((item) => ({
        lineIndex: item.lineIndex,
        extractedSkuCode: item.extractedSkuCode,
        rawName: item.rawName,
        quantity: item.quantity,
      })),
      shippingFee,
      discount,
      undefined,
      existing.priceStatus === 'CONFIRMED' ? 'CONFIRMED' : undefined,
    );

    const rawExtractedData: Record<string, unknown> = {
      parserVersion: 'hktvmall-waybill-v2',
      reparsedAt: new Date().toISOString(),
      filename: existing.pdfFilename,
      pageCount: raw.pageCount,
      orderNo: raw.orderNo,
      waybillNo: raw.waybillNo,
      merchantCode: raw.merchantCode,
      storeName: raw.storeName,
      deliveryCode: raw.deliveryCode,
      routeCode: raw.routeCode,
      packingColor: raw.packingColor,
      handlingTag: raw.handlingTag,
      customerName: raw.customerName,
      shippingAddress: raw.shippingAddress,
      deliveryDistrict: raw.deliveryDistrict,
      sortingZone: raw.sortingZone,
      pickupDate: raw.pickupDate,
      pickupBatch: raw.pickupBatch,
      deliveryDate: raw.deliveryDate,
      deliveryTimeSlot: raw.deliveryTimeSlot,
      orderDate: raw.orderDate,
      items: raw.items,
    };

    const resolvedOrderDate =
      (raw.orderDate ? parseOptionalDate(raw.orderDate) : null) ??
      existing.orderDate ??
      parseOptionalDate(deriveOrderDateFromOrderNo(existing.orderNo));

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      return tx.order.update({
        where: { id },
        data: {
          storeId: nextStoreId,
          waybillNo: nextWaybillNo,
          deliveryCode: raw.deliveryCode ?? existing.deliveryCode,
          routeCode: raw.routeCode ?? existing.routeCode,
          packingColor: raw.packingColor ?? existing.packingColor,
          handlingTag: raw.handlingTag ?? existing.handlingTag,
          customerName: raw.customerName ?? existing.customerName,
          shippingAddress: raw.shippingAddress ?? existing.shippingAddress,
          deliveryDistrict: raw.deliveryDistrict ?? existing.deliveryDistrict,
          sortingZone: raw.sortingZone ?? existing.sortingZone,
          pickupDate: raw.pickupDate ? parseOptionalDate(raw.pickupDate) : existing.pickupDate,
          pickupBatch: raw.pickupBatch ?? existing.pickupBatch,
          deliveryDate: raw.deliveryDate ? parseOptionalDate(raw.deliveryDate) : existing.deliveryDate,
          deliveryTimeSlot: raw.deliveryTimeSlot ?? existing.deliveryTimeSlot,
          orderDate: resolvedOrderDate,
          totalAmount: computedTotal,
          priceStatus: computedPriceStatus,
          rawExtractedData: rawExtractedData as Prisma.InputJsonValue,
          items: {
            create: resolvedItems,
          },
        },
        include: ORDER_INCLUDE,
      });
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
