export type StorageDriver = 'local' | 's3' | 'gcs';

export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

export interface AuthStatusDto {
  initialized: boolean;
}

export interface AuthResponseDto {
  token: string;
  user: AuthUserDto;
}

export type OrderStatus =
  | 'PENDING_PICKUP'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURNED';

export type PriceStatus = 'UNMATCHED' | 'PARTIAL' | 'MATCHED' | 'CONFIRMED';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  database: {
    connected: boolean;
    error?: string;
    counts?: {
      stores: number;
      categories: number;
      products: number;
      orders: number;
      orderItems: number;
    };
  };
  storage: {
    driver: StorageDriver;
  };
}

export interface StoreDto {
  id: string;
  platform: string;
  merchantCode: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryDto {
  id: string;
  code: string | null;
  name: string;
  level: number;
  parentId: string | null;
  path: string;
  sortOrder: number;
  color: string;
  isActive: boolean;
  breadcrumb?: string;
  productCount?: number;
  childrenCount?: number;
  children?: CategoryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductDto {
  id: string;
  skuCode: string;
  name: string;
  brand: string | null;
  categoryId: string | null;
  category?: CategoryDto | null;
  categoryBreadcrumb?: string | null;
  defaultPrice: number;
  costPrice: number | null;
  unit: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  hktvAliases: string[];
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedProductsResponse {
  items: ProductDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface OrderItemDto {
  id: string;
  orderId: string;
  lineIndex: number;
  extractedSkuCode: string | null;
  productId: string | null;
  product?: ProductDto | null;
  rawName: string | null;
  quantity: number;
  unitPrice: number | null;
  costPrice: number | null;
  subtotal: number | null;
}

export interface OrderDto {
  id: string;
  orderNo: string;
  storeId: string | null;
  store?: StoreDto | null;
  status: OrderStatus;
  waybillNo: string | null;
  deliveryCode: string | null;
  routeCode: string | null;
  packingColor: string | null;
  handlingTag: string | null;
  customerName: string | null;
  shippingAddress: string | null;
  deliveryDistrict: string | null;
  sortingZone: string | null;
  pickupDate: string | null;
  pickupBatch: string | null;
  deliveryDate: string | null;
  deliveryTimeSlot: string | null;
  orderDate: string | null;
  shippingFee: number;
  discount: number;
  totalAmount: number | null;
  priceStatus: PriceStatus;
  pdfKey: string | null;
  pdfFilename: string | null;
  pdfUrl?: string | null;
  notes: string | null;
  items?: OrderItemDto[];
  itemCount?: number;
  totalQuantity?: number;
  estimatedCostTotal?: number | null;
  estimatedProfit?: number | null;
  unmatchedItemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedOrdersResponse {
  items: OrderDto[];
  total: number;
  page: number;
  pageSize: number;
}

export type DashboardPeriod = 'all' | '30d' | 'month';

export interface TopSaleSkuDto {
  skuKey: string;
  skuCode: string | null;
  productId: string | null;
  name: string;
  categoryBreadcrumb: string | null;
  totalQuantity: number;
  orderCount: number;
  estimatedRevenue: number;
  estimatedProfit: number | null;
  hasPriceData: boolean;
}

export interface RepeatAddressDto {
  addressKey: string;
  displayAddress: string;
  deliveryDistrict: string | null;
  orderCount: number;
  sameCustomerRepeat: boolean;
  customerNames: string[];
  totalQuantity: number;
  totalEstimatedRevenue: number;
  lastOrderDate: string | null;
  topSkus: string[];
}

export interface DashboardSummaryDto {
  period: DashboardPeriod;
  counts: {
    stores: number;
    categories: number;
    products: number;
    orders: number;
    orderItems: number;
  };
  metrics: {
    totalOrders: number;
    totalUnitsSold: number;
    pendingPickupOrders: number;
    totalEstimatedRevenue: number;
    totalEstimatedCost: number;
    totalEstimatedProfit: number;
    profitMarginPct: number | null;
    unmatchedOrdersCount: number;
    ordersWithPdfCount: number;
    uniqueAddressesCount: number;
    repeatAddressesCount: number;
    repeatOrdersCount: number;
    repeatAddressRatePct: number | null;
  };
  statusBreakdown: Array<{
    status: OrderStatus;
    count: number;
  }>;
  topSkus: TopSaleSkuDto[];
  repeatAddresses: RepeatAddressDto[];
  recentOrders: OrderDto[];
}

export type SkuMatchType = 'EXACT_SKU' | 'ALIAS' | 'NAME' | 'UNMATCHED';

export interface ParsedWaybillItemDto {
  lineIndex: number;
  extractedSkuCode: string | null;
  rawName: string;
  quantity: number;
  matchType: SkuMatchType;
  productId: string | null;
  product: ProductDto | null;
  unitPrice: number | null;
  costPrice: number | null;
}

export interface ParsedWaybillDto {
  filename: string;
  pageCount: number;
  orderNo: string | null;
  duplicateOrderId: string | null;
  waybillNo: string | null;
  merchantCode: string | null;
  storeName: string | null;
  matchedStoreId: string | null;
  deliveryCode: string | null;
  routeCode: string | null;
  packingColor: string | null;
  handlingTag: string | null;
  customerName: string | null;
  shippingAddress: string | null;
  deliveryDistrict: string | null;
  sortingZone: string | null;
  pickupDate: string | null;
  pickupBatch: string | null;
  deliveryDate: string | null;
  deliveryTimeSlot: string | null;
  orderDate: string | null;
  items: ParsedWaybillItemDto[];
  warnings: string[];
  rawTextPreview: string;
  rawExtractedData: Record<string, unknown>;
}

export interface RematchResultDto {
  matchedItemsCount: number;
  updatedOrdersCount: number;
  remainingUnmatchedItems: number;
}
