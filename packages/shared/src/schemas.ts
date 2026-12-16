import { z } from 'zod';

const nullableMoney = (msg: string) =>
  z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? null : val),
    z.union([z.null(), z.coerce.number().min(0, msg)]),
  );

export const createStoreSchema = z.object({
  platform: z.string().trim().min(1).max(32).default('HKTVMALL'),
  merchantCode: z.string().trim().min(1, '商戶編號不能為空').max(64),
  name: z.string().trim().min(1, '商店名稱不能為空').max(120),
  isActive: z.boolean().default(true),
});

export const createCategorySchema = z.object({
  code: z.string().trim().max(64).nullable().optional(),
  name: z.string().trim().min(1, '分類名稱不能為空').max(80),
  parentId: z.string().trim().min(1).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, '顏色需為 Hex 格式（例如 #10b981）')
    .default('#64748b'),
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createProductSchema = z.object({
  skuCode: z.string().trim().min(1, 'SKU 編碼不能為空').max(80),
  name: z.string().trim().min(1, '產品名稱不能為空').max(200),
  brand: z.string().trim().max(100).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  defaultPrice: z.coerce.number().min(0, '標準售價不可小於 0'),
  costPrice: nullableMoney('成本價不可小於 0').optional(),
  unit: z.string().trim().max(80).nullable().optional(),
  hktvAliases: z.array(z.string().trim().min(1)).default([]),
  notes: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = createProductSchema.partial();

export const orderItemInputSchema = z.object({
  lineIndex: z.coerce.number().int().min(1).default(1),
  extractedSkuCode: z.string().trim().max(80).nullable().optional(),
  productId: z.string().trim().min(1).nullable().optional(),
  rawName: z.string().trim().max(300).nullable().optional(),
  quantity: z.coerce.number().int().min(1, '數量至少為 1'),
  unitPrice: nullableMoney('單價不可小於 0').optional(),
  costPrice: nullableMoney('成本價不可小於 0').optional(),
});

export const createOrderSchema = z.object({
  orderNo: z.string().trim().min(1, '訂單編號不能為空').max(64),
  storeId: z.string().trim().min(1).nullable().optional(),
  status: z
    .enum(['PENDING_PICKUP', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'])
    .default('PENDING_PICKUP'),
  waybillNo: z.string().trim().max(64).nullable().optional(),
  deliveryCode: z.string().trim().max(20).nullable().optional(),
  routeCode: z.string().trim().max(64).nullable().optional(),
  packingColor: z.string().trim().max(32).nullable().optional(),
  handlingTag: z.string().trim().max(64).nullable().optional(),
  customerName: z.string().trim().max(120).nullable().optional(),
  shippingAddress: z.string().trim().max(300).nullable().optional(),
  deliveryDistrict: z.string().trim().max(80).nullable().optional(),
  sortingZone: z.string().trim().max(80).nullable().optional(),
  pickupDate: z.string().nullable().optional(),
  pickupBatch: z.string().trim().max(20).nullable().optional(),
  deliveryDate: z.string().nullable().optional(),
  deliveryTimeSlot: z.string().trim().max(40).nullable().optional(),
  orderDate: z.string().nullable().optional(),
  shippingFee: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  totalAmount: nullableMoney('總金額不可小於 0').optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  priceStatus: z.enum(['UNMATCHED', 'PARTIAL', 'MATCHED', 'CONFIRMED']).optional(),
  rawExtractedData: z.record(z.unknown()).nullable().optional(),
  rememberAliases: z.boolean().optional(),
  items: z.array(orderItemInputSchema).min(1, '至少需加入一項商品明細'),
});

export const updateOrderSchema = createOrderSchema.partial();

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING_PICKUP', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']),
});

export const setupAdminSchema = z.object({
  name: z.string().trim().min(1, '請輸入管理員名稱').max(80),
  email: z.string().trim().email('請輸入有效的 Email 格式').max(120),
  password: z.string().min(8, '密碼長度至少需要 8 個字元').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('請輸入有效的 Email 格式'),
  password: z.string().min(1, '請輸入密碼'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '請輸入目前密碼'),
  newPassword: z.string().min(8, '新密碼長度至少需要 8 個字元').max(128),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type OrderItemInput = z.infer<typeof orderItemInputSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderInput = z.infer<typeof updateOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type SetupAdminInput = z.infer<typeof setupAdminSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
