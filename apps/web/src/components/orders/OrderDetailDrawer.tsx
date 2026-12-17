import { useRef, useState } from 'react';
import {
  Calendar,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  MapPin,
  Package,
  Pencil,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import {
  deriveOrderDateFromOrderNo,
  type OrderDto,
  type OrderStatus,
} from '@hktvmall-oms/shared';
import {
  deleteOrderPdf,
  fetchOrder,
  rematchSingleOrder,
  reparseOrderPdf,
  updateOrderStatus,
  uploadOrderPdf,
} from '@/lib/api';
import { appendQueryParams, resolveFileUrl } from '@/lib/auth-storage';
import {
  ORDER_STATUS_OPTIONS,
  PRICE_STATUS_META,
  formatHKD,
  formatShortDate,
} from '@/lib/order-constants';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

interface OrderDetailDrawerProps {
  order: OrderDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (order: OrderDto) => void;
  onDelete: (order: OrderDto) => void;
  onUpdated: (order: OrderDto) => Promise<void> | void;
}

const isImageAttachment = (keyOrName: string | null | undefined): boolean =>
  Boolean(keyOrName && /\.(jpe?g|png|webp|gif)$/i.test(keyOrName));

export const OrderDetailDrawer = ({
  order,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  onUpdated,
}: OrderDetailDrawerProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busyPdf, setBusyPdf] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [busyRematch, setBusyRematch] = useState(false);
  const [zoomedImage, setZoomedImage] = useState(false);
  const [rematchNotice, setRematchNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!order) return null;

  const attachmentIsImage = isImageAttachment(order.pdfKey ?? order.pdfFilename);

  const priceMeta = PRICE_STATUS_META[order.priceStatus];
  const items = order.items ?? [];
  const profitVal = order.estimatedProfit ?? null;
  const marginPct =
    profitVal !== null && order.totalAmount && order.totalAmount > 0
      ? (profitVal / order.totalAmount) * 100
      : null;

  const resolvedPdfUrl = resolveFileUrl(order.pdfUrl);
  const previewPdfUrl = resolvedPdfUrl
    ? `${resolvedPdfUrl.split('#')[0]}#navpanes=0&view=FitH`
    : null;
  const downloadUrl = resolvedPdfUrl
    ? appendQueryParams(resolvedPdfUrl, {
        download: '1',
        name: order.pdfFilename ?? `${order.orderNo}.pdf`,
      })
    : null;

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    setBusyStatus(true);
    setError(null);
    try {
      const updated = await updateOrderStatus(order.id, nextStatus);
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新訂單狀態失敗');
    } finally {
      setBusyStatus(false);
    }
  };

  const handleUploadPdf = async (file: File | undefined) => {
    if (!file) return;
    setBusyPdf(true);
    setError(null);
    try {
      const updated = await uploadOrderPdf(order.id, file);
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '上傳 PDF 失敗');
    } finally {
      setBusyPdf(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRematch = async () => {
    setBusyRematch(true);
    setError(null);
    setRematchNotice(null);
    try {
      const res = await rematchSingleOrder(order.id);
      const refreshed = await fetchOrder(order.id);
      await onUpdated(refreshed);
      setRematchNotice(
        res.matchedItemsCount > 0
          ? `已成功配對 ${res.matchedItemsCount} 項商品並重算金額與毛利！`
          : '目前產品庫尚無可配對的 SKU，請先至產品庫建檔後再重試。',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '重新配對失敗');
    } finally {
      setBusyRematch(false);
    }
  };

  const handleReparsePdf = async () => {
    if (
      !window.confirm(
        '確定要以新版解析器重新解析此運單 PDF 嗎？這會更新本單的 HKTV Mall SKU ID、貨品明細與物流欄位並自動重新配對產品庫。',
      )
    ) {
      return;
    }
    setBusyPdf(true);
    setError(null);
    setRematchNotice(null);
    try {
      const updated = await reparseOrderPdf(order.id);
      await onUpdated(updated);
      setRematchNotice('已重新解析運單 PDF，並更新 HKTV Mall SKU ID 與物流資訊！');
    } catch (err) {
      setError(err instanceof Error ? err.message : '重新解析 PDF 失敗');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleRemovePdf = async () => {
    if (!window.confirm('確定要移除此訂單的 PDF 附件嗎？')) return;
    setBusyPdf(true);
    setError(null);
    try {
      const updated = await deleteOrderPdf(order.id);
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除 PDF 失敗');
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-none p-0 sm:w-[90vw] lg:w-[70vw]">
        {/* Top bar */}
        <SheetHeader className="bg-muted/20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="font-mono text-lg">{order.orderNo}</SheetTitle>
                {order.waybillNo && (
                  <Badge variant="outline" className="font-mono text-xs">
                    運單 {order.waybillNo}
                  </Badge>
                )}
                {order.handlingTag && (
                  <Badge variant="destructive" className="text-xs">
                    {order.handlingTag}
                  </Badge>
                )}
                <Badge variant={priceMeta.variant}>{priceMeta.label}</Badge>
              </div>
              <SheetDescription>
                {order.store
                  ? `${order.store.merchantCode} · ${order.store.name}`
                  : '未指定商戶'}
                {order.routeCode ? ` · 路線 ${order.routeCode}` : ''}
              </SheetDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="訂單狀態"
                disabled={busyStatus}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium shadow-xs focus:outline-none focus:ring-2 focus:ring-ring"
                value={order.status}
                onChange={(e) => void handleStatusChange(e.target.value as OrderStatus)}
              >
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Button variant="outline" size="sm" onClick={() => onEdit(order)}>
                <Pencil className="h-3.5 w-3.5" /> 編輯
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => onDelete(order)}
              >
                <Trash2 className="h-3.5 w-3.5" /> 刪除
              </Button>
            </div>
          </div>

          {error && (
            <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
              {error}
            </div>
          )}
          {rematchNotice && (
            <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
              {rematchNotice}
            </div>
          )}
        </SheetHeader>

        {/* Split body: Left = Details & Items, Right = Embedded PDF Viewer */}
        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12">
          {/* Left Pane */}
          <div className="overflow-y-auto border-b p-5 space-y-5 lg:col-span-5 lg:border-b-0 lg:border-r">
            {/* Logistics & Recipient Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3 space-y-1.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" /> 下單與取貨排程
                </p>
                <div className="flex justify-between">
                  <span className="font-medium text-foreground">客人下單日期</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatShortDate(order.orderDate ?? deriveOrderDateFromOrderNo(order.orderNo))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-foreground">取貨日期</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatShortDate(order.pickupDate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">送貨日期 / 時段</span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatShortDate(order.deliveryDate)}
                    {order.deliveryTimeSlot ? ` · ${order.deliveryTimeSlot}` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">派送代號 / 包裝色</span>
                  <span className="font-medium">
                    {[order.deliveryCode, order.packingColor].filter(Boolean).join(' · ') || '—'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border p-3 space-y-1.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                  <User className="h-3.5 w-3.5" /> 收件人與派送區
                </p>
                <p className="font-medium text-sm">{order.customerName ?? '未填寫收件人'}</p>
                <p className="flex items-start gap-1 text-muted-foreground leading-relaxed">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{order.shippingAddress ?? '未填寫地址'}</span>
                </p>
                {(order.deliveryDistrict || order.sortingZone) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {order.deliveryDistrict && (
                      <Badge variant="secondary">{order.deliveryDistrict}</Badge>
                    )}
                    {order.sortingZone && <Badge variant="outline">{order.sortingZone}</Badge>}
                  </div>
                )}
              </div>
            </div>

            {/* Order Items List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Package className="h-4 w-4 text-muted-foreground" />
                  貨品明細（{items.length} 項 · 共 {order.totalQuantity ?? 0} 件）
                </h4>
                {(order.unmatchedItemCount ?? 0) > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={busyRematch}
                    onClick={() => void handleRematch()}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busyRematch ? '配對中...' : '重新配對 SKU'}
                  </Button>
                )}
              </div>

              <div className="divide-y rounded-lg border">
                {items.map((item) => {
                  const matched = item.product;
                  return (
                    <div key={item.id} className="flex items-start gap-3 p-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/30">
                        {matched?.imageUrl ? (
                          <img
                            src={resolveFileUrl(matched.imageUrl) ?? undefined}
                            alt={matched.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-muted-foreground/50" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">#{item.lineIndex}</span>
                          {(matched?.skuCode || item.extractedSkuCode) && (
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {matched?.skuCode ?? item.extractedSkuCode}
                            </Badge>
                          )}
                          {!matched && (
                            <Badge variant="warning" className="text-[10px]">
                              未關聯產品庫
                            </Badge>
                          )}
                        </div>

                        <p className="text-sm font-medium leading-snug">
                          {matched?.name ?? item.rawName ?? '未命名商品'}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {matched?.categoryBreadcrumb && (
                            <span className="inline-flex items-center gap-1">
                              <Tag className="h-3 w-3" /> {matched.categoryBreadcrumb}
                            </span>
                          )}
                          {matched?.unit && <span>· {matched.unit}</span>}
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums text-xs space-y-0.5">
                        <p className="text-sm font-semibold">{formatHKD(item.subtotal)}</p>
                        <p className="text-muted-foreground">
                          {formatHKD(item.unitPrice)} × {item.quantity}
                        </p>
                        {item.costPrice !== null && (
                          <p className="text-[11px] text-muted-foreground">
                            成本 {formatHKD(item.costPrice)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Financial Breakdown */}
            <div className="rounded-lg border bg-muted/20 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>運費 / 折扣</span>
                <span className="tabular-nums">
                  +{formatHKD(order.shippingFee)} / -{formatHKD(order.discount)}
                </span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>預估訂單總額</span>
                <span className="tabular-nums text-base">{formatHKD(order.totalAmount)}</span>
              </div>
              <Separator />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>預估總成本</span>
                <span className="tabular-nums">{formatHKD(order.estimatedCostTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">預估毛利 / 毛利率</span>
                {profitVal !== null ? (
                  <Badge variant={profitVal >= 0 ? 'success' : 'destructive'}>
                    {formatHKD(profitVal)}
                    {marginPct !== null ? ` (${marginPct.toFixed(1)}%)` : ''}
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">缺少成本價資料</span>
                )}
              </div>
            </div>

            {order.notes && (
              <div className="rounded-lg border p-3 text-xs space-y-1">
                <p className="font-semibold text-muted-foreground">訂單備註</p>
                <p className="whitespace-pre-wrap text-foreground">{order.notes}</p>
              </div>
            )}
          </div>

          {/* Right Pane: Embedded PDF / Image Viewer */}
          <div className="flex flex-col bg-muted/25 lg:col-span-7 min-h-[420px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                {attachmentIsImage ? (
                  <ImageIcon className="h-4 w-4 shrink-0 text-indigo-600" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <span className="truncate text-xs font-medium">
                  {order.pdfFilename ?? '尚未上傳運單 PDF / 圖片'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => void handleUploadPdf(e.target.files?.[0])}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={busyPdf}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {order.pdfUrl ? '替換檔案' : '上傳 PDF / 圖片'}
                </Button>
                {resolvedPdfUrl && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={busyPdf}
                      onClick={() => void handleReparsePdf()}
                      title="以最新解析器重新擷取 SKU ID、品項與物流欄位"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busyPdf ? 'animate-spin' : ''}`} />
                      重新解析
                    </Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                      <a href={resolvedPdfUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> 新分頁
                      </a>
                    </Button>
                    {downloadUrl && (
                      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                        <a href={downloadUrl} download>
                          <Download className="h-3.5 w-3.5" /> 下載
                        </a>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      disabled={busyPdf}
                      onClick={() => void handleRemovePdf()}
                      title="移除 PDF"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </div>

            {resolvedPdfUrl && attachmentIsImage ? (
              <div className="flex-1 overflow-auto bg-neutral-100 p-4">
                <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>點擊圖片可切換原始比例放大檢視</span>
                  <button
                    type="button"
                    className="underline hover:text-foreground cursor-pointer"
                    onClick={() => setZoomedImage((z) => !z)}
                  >
                    {zoomedImage ? '適應視窗寬度' : '放大檢視 (160%)'}
                  </button>
                </div>
                <img
                  src={resolvedPdfUrl}
                  alt={`訂單附件圖片 - ${order.orderNo}`}
                  onClick={() => setZoomedImage((z) => !z)}
                  className={`mx-auto rounded-md border bg-white shadow-xs transition-all cursor-zoom-in ${
                    zoomedImage ? 'w-[160%] max-w-none cursor-zoom-out' : 'w-full max-w-full'
                  }`}
                />
              </div>
            ) : previewPdfUrl ? (
              <iframe
                key={previewPdfUrl}
                src={previewPdfUrl}
                title={`訂單 PDF - ${order.orderNo}`}
                className="h-full w-full flex-1 border-0 bg-white"
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <FileText className="mb-3 h-12 w-12 text-muted-foreground/40" />
                <p className="text-sm font-medium">此訂單尚未附加運單 PDF 或圖片</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  上傳 HKTV Mall 運單 PDF 或圖片（JPG / PNG / WebP）後即可直接於此內嵌預覽與隨時下載原檔。
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  disabled={busyPdf}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="h-4 w-4" /> 立即上傳 PDF / 圖片
                </Button>
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
