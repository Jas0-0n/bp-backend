import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  deriveOrderDateFromOrderNo,
  type CategoryDto,
  type OrderDto,
  type OrderStatus,
  type ParsedWaybillDto,
  type ProductDto,
  type SkuMatchType,
  type StoreDto,
} from '@hktvmall-oms/shared';
import {
  createOrder,
  deleteOrderPdf,
  parseOrderPdf,
  updateOrder,
  uploadOrderPdf,
} from '@/lib/api';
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
  matchType?: SkuMatchType;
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

const MATCH_BADGE: Record<
  SkuMatchType,
  { label: string; variant: 'success' | 'default' | 'secondary' | 'warning' }
> = {
  EXACT_SKU: { label: 'SKU 精準配對', variant: 'success' },
  ALIAS: { label: '別名自動配對', variant: 'default' },
  NAME: { label: '品名自動配對', variant: 'secondary' },
  UNMATCHED: { label: '未建檔 SKU', variant: 'warning' },
};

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

  const [orderDate, setOrderDate] = useState('');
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
  const [rememberAliases, setRememberAliases] = useState(true);
  const [items, setItems] = useState<DraftOrderItem[]>([createEmptyItem()]);

  const [pendingPdf, setPendingPdf] = useState<File | null>(null);
  const [removeExistingPdf, setRemoveExistingPdf] = useState(false);

  const [parsingPdf, setParsingPdf] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParsedWaybillDto | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);

  const [quickSkuOpen, setQuickSkuOpen] = useState(false);
  const [quickSkuRowIdx, setQuickSkuRowIdx] = useState<number | null>(null);
  const [quickSkuInitial, setQuickSkuInitial] = useState<{ skuCode?: string; name?: string } | null>(
    null,
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingPdf(null);
    setRemoveExistingPdf(false);
    setParsedResult(null);
    setShowRawPreview(false);
    setRememberAliases(true);

    if (editingOrder) {
      setOrderNo(editingOrder.orderNo);
      setWaybillNo(editingOrder.waybillNo ?? '');
      setStoreId(editingOrder.storeId ?? stores[0]?.id ?? '');
      setStatus(editingOrder.status);
      setOrderDate(
        toDateInputValue(editingOrder.orderDate) ||
          deriveOrderDateFromOrderNo(editingOrder.orderNo) ||
          '',
      );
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
      setOrderDate('');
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

  const applyParsedWaybill = (data: ParsedWaybillDto) => {
    setParsedResult(data);
    if (data.orderNo) setOrderNo(data.orderNo);
    const derivedDate = data.orderDate ?? deriveOrderDateFromOrderNo(data.orderNo);
    if (derivedDate) setOrderDate(derivedDate);
    if (data.waybillNo) setWaybillNo(data.waybillNo);
    if (data.matchedStoreId) setStoreId(data.matchedStoreId);
    if (data.pickupDate) setPickupDate(data.pickupDate);
    if (data.pickupBatch) setPickupBatch(data.pickupBatch);
    if (data.deliveryDate) setDeliveryDate(data.deliveryDate);
    if (data.deliveryTimeSlot) setDeliveryTimeSlot(data.deliveryTimeSlot);
    if (data.deliveryCode) setDeliveryCode(data.deliveryCode);
    if (data.routeCode) setRouteCode(data.routeCode);
    if (data.packingColor) setPackingColor(data.packingColor);
    if (data.handlingTag) setHandlingTag(data.handlingTag);
    if (data.customerName) setCustomerName(data.customerName);
    if (data.deliveryDistrict) setDeliveryDistrict(data.deliveryDistrict);
    if (data.sortingZone) setSortingZone(data.sortingZone);
    if (data.shippingAddress) setShippingAddress(data.shippingAddress);

    if (data.items.length > 0) {
      setItems(
        data.items.map((item, idx) => ({
          key: `parsed-${idx}-${Date.now()}`,
          productId: item.productId ?? '',
          extractedSkuCode: item.extractedSkuCode ?? '',
          rawName: item.rawName,
          quantity: String(item.quantity),
          unitPrice: item.unitPrice !== null ? String(item.unitPrice) : '',
          costPrice: item.costPrice !== null ? String(item.costPrice) : '',
          matchType: item.matchType,
        })),
      );
    }
  };

  const runPdfAutoParse = async (file: File) => {
    setParsingPdf(true);
    setError(null);
    try {
      const parsed = await parseOrderPdf(file);
      applyParsedWaybill(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF 自動解析失敗，請改為手動填寫');
    } finally {
      setParsingPdf(false);
    }
  };

  const handleSelectPdfFile = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isImage =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(lower);
    if (!isPdf && !isImage) {
      setError('僅支援上傳 PDF 或圖片（JPG / PNG / WebP）格式檔案');
      return;
    }
    setError(null);
    setPendingPdf(file);
    setRemoveExistingPdf(false);

    // Automatically parse when creating a new order
    if (!editingOrder) {
      void runPdfAutoParse(file);
    }
  };

  const updateItemField = (index: number, patch: Partial<DraftOrderItem>) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const handleSelectSku = (index: number, nextProductId: string) => {
    if (!nextProductId) {
      updateItemField(index, { productId: '', matchType: 'UNMATCHED' });
      return;
    }
    const product = productById.get(nextProductId);
    if (!product) return;

    const currentRow = items[index];
    updateItemField(index, {
      productId: product.id,
      extractedSkuCode: currentRow?.extractedSkuCode || product.skuCode,
      rawName: currentRow?.rawName || product.name,
      unitPrice: String(product.defaultPrice),
      costPrice: product.costPrice !== null ? String(product.costPrice) : '',
      matchType:
        currentRow?.extractedSkuCode?.toLowerCase() === product.skuCode.toLowerCase()
          ? 'EXACT_SKU'
          : undefined,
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
        orderDate: orderDate || deriveOrderDateFromOrderNo(orderNo.trim()) || null,
        shippingFee: Number(shippingFee) || 0,
        discount: Number(discount) || 0,
        notes: notes.trim() || null,
        rawExtractedData: parsedResult?.rawExtractedData ?? undefined,
        rememberAliases,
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

  const matchedParsedCount = parsedResult
    ? parsedResult.items.filter((i) => i.productId !== null).length
    : 0;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {editingOrder
                ? `編輯訂單 ${editingOrder.orderNo}`
                : '新增 HKTV Mall 訂單（支援 PDF / 圖片自動解析）'}
            </DialogTitle>
            <DialogDescription>
              拖入 HKTV Mall 出貨運單 PDF 或截圖／照片（JPG / PNG / WebP）即可自動擷取訂單號、下單與取貨日期、收件人與括號 SKU 明細，核對後一鍵儲存。
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* PDF Drag & Drop Auto-Parse Zone */}
            <div className="space-y-2.5">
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
                    {parsingPdf ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf) ? (
                      <FileText className="h-5 w-5" />
                    ) : (
                      <FileUp className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {parsingPdf
                        ? '正在自動解析運單 PDF / 圖片與配對 SKU...'
                        : pendingPdf
                          ? `已選取：${pendingPdf.name}（${(pendingPdf.size / 1024).toFixed(0)} KB）`
                          : editingOrder?.pdfFilename && !removeExistingPdf
                            ? `目前附件：${editingOrder.pdfFilename}`
                            : '拖曳 HKTV Mall 運單 PDF 或圖片到此處，自動解析並預填整張表單'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      支援 PDF 與 JPG / PNG / WebP 圖片（AI 視覺識別）· 上限 15MB
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => handleSelectPdfFile(e.target.files?.[0])}
                  />
                  {pendingPdf && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={parsingPdf}
                      onClick={() => void runPdfAutoParse(pendingPdf)}
                    >
                      <Sparkles className="h-3.5 w-3.5" /> 重新解析
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={parsingPdf}
                    onClick={() => pdfInputRef.current?.click()}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    {pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf)
                      ? '更換檔案'
                      : '選擇 PDF / 圖片'}
                  </Button>
                  {(pendingPdf || (editingOrder?.pdfFilename && !removeExistingPdf)) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setPendingPdf(null);
                        setParsedResult(null);
                        setRemoveExistingPdf(true);
                        if (pdfInputRef.current) pdfInputRef.current.value = '';
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> 移除
                    </Button>
                  )}
                </div>
              </div>

              {/* Parsed result feedback banner */}
              {parsedResult && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
                    parsedResult.duplicateOrderId || parsedResult.warnings.length > 0
                      ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-medium">
                      {parsedResult.duplicateOrderId || parsedResult.warnings.length > 0 ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      )}
                      <span>
                        自動解析完成（共 {parsedResult.pageCount} 頁）：
                        {parsedResult.orderNo ? ` 訂單 ${parsedResult.orderNo}` : ' 未識別訂單號'}
                        {' · '}
                        擷取 {parsedResult.items.length} 項商品，成功配對 {matchedParsedCount} 項 SKU
                      </span>
                    </div>
                    <button
                      type="button"
                      className="underline opacity-80 hover:opacity-100 cursor-pointer"
                      onClick={() => setShowRawPreview((v) => !v)}
                    >
                      {showRawPreview ? '隱藏原始文字' : '檢視擷取原始文字'}
                    </button>
                  </div>

                  {parsedResult.warnings.length > 0 && (
                    <ul className="list-disc pl-5 space-y-0.5 text-amber-800">
                      {parsedResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}

                  {showRawPreview && (
                    <pre className="mt-2 max-h-40 overflow-auto rounded border bg-background/80 p-2 font-mono text-[11px] text-foreground whitespace-pre-wrap">
                      {parsedResult.rawTextPreview || '（無文字層內容）'}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* Section 1: Core Order & Store */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="orderNo">訂單號碼 (Order No.) *</Label>
                <Input
                  id="orderNo"
                  placeholder="H261207516674"
                  value={orderNo}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    const prevDerived = deriveOrderDateFromOrderNo(orderNo);
                    const nextDerived = deriveOrderDateFromOrderNo(nextVal);
                    setOrderNo(nextVal);
                    if (nextDerived && (!orderDate || orderDate === prevDerived)) {
                      setOrderDate(nextDerived);
                    }
                  }}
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
                下單、取貨與物流排程
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="orderDate" className="text-xs">
                    客人下單日期 <span className="text-[10px] font-normal text-muted-foreground">(由單號自動推算)</span>
                  </Label>
                  <Input
                    id="orderDate"
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                  />
                </div>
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
                  <p className="text-sm font-semibold">貨品明細（自動 SKU 配對）*</p>
                  <p className="text-xs text-muted-foreground">
                    系統會自動依括號 SKU 編碼與別名配對產品庫；未建檔商品可直接按「快速建檔此 SKU」一鍵補齊。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuickSkuRowIdx(null);
                      setQuickSkuInitial(null);
                      setQuickSkuOpen(true);
                    }}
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
                  const matchBadge = row.matchType ? MATCH_BADGE[row.matchType] : null;

                  return (
                    <div key={row.key} className="rounded-lg border bg-muted/15 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <Badge variant="outline" className="text-[11px]">
                            #{idx + 1}
                          </Badge>
                          {matchBadge && (
                            <Badge variant={matchBadge.variant} className="text-[10px]">
                              {matchBadge.label}
                            </Badge>
                          )}
                          {!matchBadge && !row.productId && (row.extractedSkuCode || row.rawName) && (
                            <Badge variant="warning" className="text-[10px]">
                              未配對 SKU
                            </Badge>
                          )}
                          {matched?.categoryBreadcrumb && (
                            <span className="truncate text-xs text-muted-foreground">
                              {matched.categoryBreadcrumb}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {!row.productId && (row.extractedSkuCode || row.rawName) && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => {
                                setQuickSkuRowIdx(idx);
                                setQuickSkuInitial({
                                  skuCode: row.extractedSkuCode || undefined,
                                  name: row.rawName || undefined,
                                });
                                setQuickSkuOpen(true);
                              }}
                            >
                              <PackagePlus className="h-3 w-3" /> 快速建檔此 SKU
                            </Button>
                          )}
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
                            <option value="">（尚未配對 SKU — 可先存單日後補配對）</option>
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

                        {(!row.productId || row.rawName) && (
                          <>
                            <div className="sm:col-span-4 space-y-1">
                              <Label className="text-[11px] text-muted-foreground">
                                單據抽取 SKU 編碼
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
                                單據原始貨品名稱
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

              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={rememberAliases}
                  onChange={(e) => setRememberAliases(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-input accent-primary"
                />
                <span>
                  儲存時自動將手動配對的原始品名記進該 SKU 的 `hktvAliases` 別名庫（下次出現同款商品自動配對）
                </span>
              </label>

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
              <Button type="submit" disabled={submitting || parsingPdf}>
                {submitting ? '儲存中...' : editingOrder ? '儲存變更' : '建立訂單'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inline Quick Create SKU Dialog (pre-filled from unmatched PDF line!) */}
      <ProductFormDialog
        open={quickSkuOpen}
        onOpenChange={setQuickSkuOpen}
        categories={categories}
        editingProduct={null}
        initialValues={quickSkuInitial}
        onSaved={async (createdSku) => {
          await onProductCreated();
          if (quickSkuRowIdx !== null) {
            updateItemField(quickSkuRowIdx, {
              productId: createdSku.id,
              extractedSkuCode: createdSku.skuCode,
              unitPrice: String(createdSku.defaultPrice),
              costPrice: createdSku.costPrice !== null ? String(createdSku.costPrice) : '',
              matchType: 'EXACT_SKU',
            });
          }
        }}
      />
    </>
  );
};
