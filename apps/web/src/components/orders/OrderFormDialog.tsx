import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, FileUp, PackagePlus, Plus, Trash2 } from 'lucide-react';
import type {
  CategoryDto,
  OrderDto,
  OrderStatus,
  ProductDto,
  StoreDto,
} from '@hktvmall-oms/shared';
import { createOrder, deleteOrderPdf, updateOrder, uploadOrderPdf } from '@/lib/api';
import {
  ORDER_STATUS_OPTIONS,
  formatHKD,
  toDateInputValue,
} from '@/lib/order-constants';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ProductFormDialog } from '@/components/products/ProductFormDialog';

interface DraftOrderItem {
  key: string;
  productId: string;
  extractedSkuCode: string;
  rawName: string;
  quantity: string;
  unitPrice: string;
  costPrice: string;
}

interface OrderFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingOrder: OrderDto | null;
  stores: StoreDto[];
  products: ProductDto[];
  categories: CategoryDto[];
  focusPdfOnOpen?: boolean;
  onProductCreated: () => Promise<void>;
  onSaved: (savedOrder: OrderDto) => Promise<void> | void;
}

const createEmptyItem = (): DraftOrderItem => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  productId: '',
  extractedSkuCode: '',
  rawName: '',
  quantity: '1',
  unitPrice: '',
  costPrice: '',
});

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-ring';

export const OrderFormDialog = ({
  open,
  onOpenChange,
  editingOrder,
  stores,
  products,
  categories,
  focusPdfOnOpen = false,
  onProductCreated,
  onSaved,
}: OrderFormDialogProps) => {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [draggingPdf, setDraggingPdf] = useState(false);

  const [orderNo, setOrderNo] = useState('');
  const [waybillNo, setWaybillNo] = useState('');
  const [storeId, setStoreId] = useState('');
  const [status, setStatus] = useState<OrderStatus>('PENDING_PICKUP');

  const [pickupDate, setPickupDate] = useState('');
  const [pickupBatch, setPickupBatch] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [deliveryTimeSlot, setDeliveryTimeSlot] = useState('');
  const [deliveryCode, setDeliveryCode] = useState('');
  const [routeCode, setRouteCode] = useState('');
  const [packingColor, setPackingColor] = useState('');
  const [handlingTag, setHandlingTag] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [deliveryDistrict, setDeliveryDistrict] = useState('');
  const [sortingZone, setSortingZone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');

  const [shippingFee, setShippingFee] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftOrderItem[]>([createEmptyItem()]);

  const [pendingPdf, setPendingPdf] = useState<File | null>(null);
  const [removeExistingPdf, setRemoveExistingPdf] = useState(false);

  const [quickSkuOpen, setQuickSkuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingPdf(null);
    setRemoveExistingPdf(false);

    if (editingOrder) {
      setOrderNo(editingOrder.orderNo);
      setWaybillNo(editingOrder.waybillNo ?? '');
      setStoreId(editingOrder.storeId ?? stores[0]?.id ?? '');
      setStatus(editingOrder.status);
      setPickupDate(toDateInputValue(editingOrder.pickupDate));
      setPickupBatch(editingOrder.pickupBatch ?? '');
      setDeliveryDate(toDateInputValue(editingOrder.deliveryDate));
      setDeliveryTimeSlot(editingOrder.deliveryTimeSlot ?? '');
      setDeliveryCode(editingOrder.deliveryCode ?? '');
      setRouteCode(editingOrder.routeCode ?? '');
      setPackingColor(editingOrder.packingColor ?? '');
      setHandlingTag(editingOrder.handlingTag ?? '');
      setCustomerName(editingOrder.customerName ?? '');
      setDeliveryDistrict(editingOrder.deliveryDistrict ?? '');
      setSortingZone(editingOrder.sortingZone ?? '');
      setShippingAddress(editingOrder.shippingAddress ?? '');
      setShippingFee(String(editingOrder.shippingFee ?? 0));
      setDiscount(String(editingOrder.discount ?? 0));
      setNotes(editingOrder.notes ?? '');

      const mapped = (editingOrder.items ?? []).map((item) => ({
        key: item.id,
        productId: item.productId ?? '',
        extractedSkuCode: item.extractedSkuCode ?? item.product?.skuCode ?? '',
        rawName: item.rawName ?? item.product?.name ?? '',
        quantity: String(item.quantity),
        unitPrice: item.unitPrice !== null ? String(item.unitPrice) : '',
        costPrice: item.costPrice !== null ? String(item.costPrice) : '',
      }));
      setItems(mapped.length > 0 ? mapped : [createEmptyItem()]);
    } else {
      setOrderNo('');
      setWaybillNo('');
      setStoreId(stores[0]?.id ?? '');
      setStatus('PENDING_PICKUP');
      setPickupDate('');
      setPickupBatch('');
      setDeliveryDate('');
      setDeliveryTimeSlot('');
      setDeliveryCode('');
      setRouteCode('');
      setPackingColor('');
      setHandlingTag('');
      setCustomerName('');
      setDeliveryDistrict('');
      setSortingZone('');
      setShippingAddress('');
      setShippingFee('0');
      setDiscount('0');
      setNotes('');
      setItems([createEmptyItem()]);

      if (focusPdfOnOpen) {
        setTimeout(() => pdfInputRef.current?.click(), 180);
      }
    }
  }, [open, editingOrder, stores, focusPdfOnOpen]);

  const handleSelectPdfFile = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('僅支援上傳 PDF 格式檔案');
      return;
    }
    setError(null);
    setPendingPdf(file);
    setRemoveExistingPdf(false);
  };

  const updateItemField = (index: number, patch: Partial<DraftOrderItem>) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const handleSelectSku = (index: number, nextProductId: string) => {
    if (!nextProductId) {
      updateItemField(index, { productId: '' });
      return;
    }
    const product = productById.get(nextProductId);
    if (!product) return;

    updateItemField(index, {
      productId: product.id,
      extractedSkuCode: product.skuCode,
      rawName: product.name,
      unitPrice: String(product.defaultPrice),
      costPrice: product.costPrice !== null ? String(product.costPrice) : '',
    });
  };

  const financials = useMemo(() => {
    let itemsRevenue = 0;
    let itemsCost = 0;
    let hasAnyPrice = false;
    let hasAnyCost = false;

    for (const row of items) {
      const qty = Math.max(0, Number(row.quantity) || 0);
      if (row.unitPrice.trim() !== '' && !Number.isNaN(Number(row.unitPrice))) {
        hasAnyPrice = true;
        itemsRevenue += Number(row.unitPrice) * qty;
      }
      if (row.costPrice.trim() !== '' && !Number.isNaN(Number(row.costPrice))) {
        hasAnyCost = true;
        itemsCost += Number(row.costPrice) * qty;
      }
    }

    const ship = Number(shippingFee) || 0;
    const disc = Number(discount) || 0;
    const total = hasAnyPrice ? Math.max(0, itemsRevenue + ship - disc) : null;
    const profit = total !== null && hasAnyCost ? total - itemsCost : null;
    const marginPct = profit !== null && total && total > 0 ? (profit / total) * 100 : null;

    return { itemsRevenue, itemsCost, hasAnyCost, total, profit, marginPct };
  }, [items, shippingFee, discount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!orderNo.trim()) {
      setError('請輸入訂單編號（例如 H261207516674）');
      return;
    }

    const preparedItems = items
      .filter((row) => row.productId || row.extractedSkuCode.trim() || row.rawName.trim())
      .map((row, idx) => ({
        lineIndex: idx + 1,
        productId: row.productId || null,
        extractedSkuCode: row.extractedSkuCode.trim() || null,
        rawName: row.rawName.trim() || null,
        quantity: Math.max(1, Number.parseInt(row.quantity, 10) || 1),
        unitPrice: row.unitPrice.trim() === '' ? null : Number(row.unitPrice),
        costPrice: row.costPrice.trim() === '' ? null : Number(row.costPrice),
      }));

    if (preparedItems.length === 0) {
      setError('請至少加入一項商品明細（選擇 SKU 或填寫商品編碼／品名）');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        orderNo: orderNo.trim(),
        storeId: storeId || null,
        status,
        waybillNo: waybillNo.trim() || null,
        deliveryCode: deliveryCode.trim() || null,
        routeCode: routeCode.trim() || null,
        packingColor: packingColor.trim() || null,
        handlingTag: handlingTag.trim() || null,
        customerName: customerName.trim() || null,
        shippingAddress: shippingAddress.trim() || null,
        deliveryDistrict: deliveryDistrict.trim() || null,
        sortingZone: sortingZone.trim() || null,
        pickupDate: pickupDate || null,
        pickupBatch: pickupBatch.trim() || null,
        deliveryDate: deliveryDate || null,
        deliveryTimeSlot: deliveryTimeSlot.trim() || null,
        shippingFee: Number(shippingFee) || 0,
        discount: Number(discount) || 0,
        notes: notes.trim() || null,
        items: preparedItems,
      };

      let saved = editingOrder
        ? await updateOrder(editingOrder.id, payload)
        : await createOrder(payload);

      if (pendingPdf) {
        saved = await uploadOrderPdf(saved.id, pendingPdf);
      } else if (removeExistingPdf && editingOrder?.pdfKey) {
        saved = await deleteOrderPdf(saved.id);
      }

      await onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存訂單失敗');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{editingOrder ? `編輯訂單 ${editingOrder.orderNo}` : '新增 HKTV Mall 訂單'}</DialogTitle>
            <DialogDescription>
              上傳商戶出貨單 PDF、填寫運單物流資料，並選擇產品 SKU 自動帶出售價與成本快照（一份 PDF 對應一張訂單）。
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* PDF Drag & Drop Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingPdf(true);
              }}
              onDragLeave={() => setDraggingPdf(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingPdf(false);
                handleSelectPdfFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-between gap-3 rounded-lg border-2 border-dashed p-4 transition-colors sm:flex-row ${
                draggingPdf ? 'border-emerald-500 bg-emerald-50/50' : 'border-border bg-muted/20'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                  {pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf) ? (
                    <FileText className="h-5 w-5" />
                  ) : (
                    <FileUp className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {pendingPdf
                      ? `待上傳：${pendingPdf.name}（${(pendingPdf.size / 1024).toFixed(0)} KB）`
                      : editingOrder?.pdfFilename && !removeExistingPdf
                        ? `目前附件：${editingOrder.pdfFilename}`
                        : '拖曳 HKTV Mall 出貨單 PDF 到此處，或點擊選擇檔案'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    僅支援 PDF（上限 15MB）· 儲存後可於右側詳情抽屜直接內嵌預覽
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => handleSelectPdfFile(e.target.files?.[0])}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => pdfInputRef.current?.click()}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf)
                    ? '更換 PDF'
                    : '選擇 PDF'}
                </Button>
                {(pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf)) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setPendingPdf(null);
                      setRemoveExistingPdf(true);
                      if (pdfInputRef.current) pdfInputRef.current.value = '';
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> 移除
                  </Button>
                )}
              </div>
            </div>

            {/* Section 1: Core Order & Store */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="orderNo">訂單號碼 (Order No.) *</Label>
                <Input
                  id="orderNo"
                  placeholder="H261207516674"
                  value={orderNo}
                  onChange={(e) => setOrderNo(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="waybillNo">運單號碼 (Waybill No.)</Label>
                <Input
                  id="waybillNo"
                  placeholder="8339506337"
                  value={waybillNo}
                  onChange={(e) => setWaybillNo(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="storeId">商戶 / 商店</Label>
                <select
                  id="storeId"
                  className={selectClass}
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                >
                  <option value="">（未指定商戶）</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.merchantCode} · {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="orderStatus">訂單狀態</Label>
                <select
                  id="orderStatus"
                  className={selectClass}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                >
                  {ORDER_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Section 2: Logistics & Schedule */}
            <div className="rounded-lg border p-3.5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                取貨、送貨與物流標籤
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="pickupDate" className="text-xs">取貨日期</Label>
                  <Input
                    id="pickupDate"
                    type="date"
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pickupBatch" className="text-xs">取貨批次</Label>
                  <Input
                    id="pickupBatch"
                    placeholder="例如：Z"
                    value={pickupBatch}
                    onChange={(e) => setPickupBatch(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="deliveryDate" className="text-xs">送貨日期</Label>
                  <Input
                    id="deliveryDate"
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="deliveryTimeSlot" className="text-xs">送貨時段</Label>
                  <Input
                    id="deliveryTimeSlot"
                    placeholder="18:00 - 22:00"
                    value={deliveryTimeSlot}
                    onChange={(e) => setDeliveryTimeSlot(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="deliveryCode" className="text-xs">派送代號</Label>
                  <Input
                    id="deliveryCode"
                    placeholder="例如：EV"
                    value={deliveryCode}
                    onChange={(e) => setDeliveryCode(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="routeCode" className="text-xs">路線批次碼</Label>
                  <Input
                    id="routeCode"
                    placeholder="261218-ETK04後Z"
                    value={routeCode}
                    onChange={(e) => setRouteCode(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="packingColor" className="text-xs">包裝顏色</Label>
                  <Input
                    id="packingColor"
                    placeholder="粉紅色"
                    value={packingColor}
                    onChange={(e) => setPackingColor(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="handlingTag" className="text-xs">特別處理標籤</Label>
                  <Input
                    id="handlingTag"
                    placeholder="酒-小心輕放"
                    value={handlingTag}
                    onChange={(e) => setHandlingTag(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Recipient */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="customerName" className="text-xs">收件人 Customer</Label>
                <Input
                  id="customerName"
                  placeholder="收件人姓名"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="deliveryDistrict" className="text-xs">派送區</Label>
                <Input
                  id="deliveryDistrict"
                  placeholder="例如：ET 坑口"
                  value={deliveryDistrict}
                  onChange={(e) => setDeliveryDistrict(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sortingZone" className="text-xs">分揀站 / 區域</Label>
                <Input
                  id="sortingZone"
                  placeholder="例如：8 ETK (將軍澳)"
                  value={sortingZone}
                  onChange={(e) => setSortingZone(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label htmlFor="shippingAddress" className="text-xs">送貨地址 Address</Label>
                <Input
                  id="shippingAddress"
                  placeholder="例如：新界, 坑口, 南豐廣場 6座"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                />
              </div>
            </div>

            {/* Section 4: Order Items with SKU matching + Quick Add SKU */}
            <div className="rounded-lg border p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">貨品明細（關聯產品 SKU）*</p>
                  <p className="text-xs text-muted-foreground">
                    選取 SKU 後自動帶出產品資訊、標準售價與成本價快照；亦可先填編碼／品名待日後補配對。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setQuickSkuOpen(true)}
                  >
                    <PackagePlus className="h-3.5 w-3.5" /> + 快速新增 SKU
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
                  >
                    <Plus className="h-3.5 w-3.5" /> 新增明細列
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                {items.map((row, idx) => {
                  const matched = row.productId ? productById.get(row.productId) : null;
                  const qty = Math.max(0, Number(row.quantity) || 0);
                  const rowSubtotal =
                    row.unitPrice.trim() !== '' && !Number.isNaN(Number(row.unitPrice))
                      ? Number(row.unitPrice) * qty
                      : null;

                  return (
                    <div
                      key={row.key}
                      className="rounded-lg border bg-muted/15 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="text-[11px]">
                            #{idx + 1}
                          </Badge>
                          {matched?.categoryBreadcrumb && (
                            <span className="truncate text-xs text-muted-foreground">
                              {matched.categoryBreadcrumb}
                            </span>
                          )}
                          {!row.productId && (row.extractedSkuCode || row.rawName) && (
                            <Badge variant="warning" className="text-[10px]">
                              未配對 SKU
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium tabular-nums">
                            小計：{formatHKD(rowSubtotal)}
                          </span>
                          {items.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() =>
                                setItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-5 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            配對產品庫 SKU
                          </Label>
                          <select
                            className={selectClass}
                            value={row.productId}
                            onChange={(e) => handleSelectSku(idx, e.target.value)}
                          >
                            <option value="">（尚未配對 SKU — 手動輸入）</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.skuCode}] {p.name} ({formatHKD(p.defaultPrice)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">數量 *</Label>
                          <Input
                            type="number"
                            min="1"
                            value={row.quantity}
                            onChange={(e) => updateItemField(idx, { quantity: e.target.value })}
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            成交單價 (HKD)
                          </Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="自動帶入"
                            value={row.unitPrice}
                            onChange={(e) => updateItemField(idx, { unitPrice: e.target.value })}
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            成本價快照 (HKD)
                          </Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="自動帶入"
                            value={row.costPrice}
                            onChange={(e) => updateItemField(idx, { costPrice: e.target.value })}
                          />
                        </div>

                        {!row.productId && (
                          <>
                            <div className="sm:col-span-4 space-y-1">
                              <Label className="text-[11px] text-muted-foreground">
                                單據 SKU 編碼（選填）
                              </Label>
                              <Input
                                placeholder="例如：1145_275mLx6"
                                value={row.extractedSkuCode}
                                onChange={(e) =>
                                  updateItemField(idx, { extractedSkuCode: e.target.value })
                                }
                              />
                            </div>
                            <div className="sm:col-span-8 space-y-1">
                              <Label className="text-[11px] text-muted-foreground">
                                原始貨品名稱（選填）
                              </Label>
                              <Input
                                placeholder="例如：BAR PACIFIC - 荔枝味手工精釀啤酒..."
                                value={row.rawName}
                                onChange={(e) => updateItemField(idx, { rawName: e.target.value })}
                              />
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Financial summary strip */}
              <div className="grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="shippingFee" className="text-xs">運費 (HKD)</Label>
                  <Input
                    id="shippingFee"
                    type="number"
                    step="0.01"
                    min="0"
                    value={shippingFee}
                    onChange={(e) => setShippingFee(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="discount" className="text-xs">折扣 (HKD)</Label>
                  <Input
                    id="discount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </div>
                <div className="rounded-lg bg-muted/40 px-3 py-2 sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-muted-foreground">預估訂單總額</p>
                    <p className="text-base font-bold tabular-nums">
                      {formatHKD(financials.total)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-muted-foreground">預估毛利 / 毛利率</p>
                    {financials.profit !== null ? (
                      <Badge variant={financials.profit >= 0 ? 'success' : 'destructive'}>
                        {formatHKD(financials.profit)}
                        {financials.marginPct !== null
                          ? ` (${financials.marginPct.toFixed(1)}%)`
                          : ''}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">待填寫成本價</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="orderNotes">備註</Label>
              <Textarea
                id="orderNotes"
                placeholder="例如：客戶要求放管理處、或帳單核對備註..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? '儲存中...' : editingOrder ? '儲存變更' : '建立訂單'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inline Quick Create SKU Dialog */}
      <ProductFormDialog
        open={quickSkuOpen}
        onOpenChange={setQuickSkuOpen}
        categories={categories}
        editingProduct={null}
        onSaved={onProductCreated}
      />
    </>
  );
};
