import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  FileUp,
  Image as ImageIcon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  deriveOrderDateFromOrderNo,
  type CategoryDto,
  type OrderDto,
  type OrderStatus,
  type PriceStatus,
  type ProductDto,
  type StoreDto,
} from '@hktvmall-oms/shared';
import type { AdminOutletContext } from '@/components/layout/AdminLayout';
import {
  deleteOrder,
  fetchCategories,
  fetchOrder,
  fetchOrders,
  fetchProducts,
  fetchStores,
  rematchUnmatchedOrders,
} from '@/lib/api';
import {
  ORDER_STATUS_META,
  ORDER_STATUS_OPTIONS,
  PRICE_STATUS_META,
  formatHKD,
  formatShortDate,
} from '@/lib/order-constants';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { OrderFormDialog } from '@/components/orders/OrderFormDialog';
import { OrderDetailDrawer } from '@/components/orders/OrderDetailDrawer';

const selectClass =
  'h-9 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-ring';

export const OrdersPage = () => {
  const { refreshHealth } = useOutletContext<AdminOutletContext>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [stores, setStores] = useState<StoreDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [priceStatus, setPriceStatus] = useState<PriceStatus | ''>('');
  const [hasPdf, setHasPdf] = useState<'' | 'true' | 'false'>('');
  const [dateField, setDateField] = useState<'orderDate' | 'pickupDate' | 'deliveryDate'>('orderDate');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [loading, setLoading] = useState(true);
  const [rematching, setRematching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [focusPdfOnOpen, setFocusPdfOnOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderDto | null>(null);

  const [drawerOrder, setDrawerOrder] = useState<OrderDto | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadReferenceData = useCallback(async () => {
    const [storeList, prodRes, catList] = await Promise.all([
      fetchStores(),
      fetchProducts({ isActive: 'true', page: 1, pageSize: 100 }),
      fetchCategories(false),
    ]);
    setStores(storeList);
    setProducts(prodRes.items);
    setCategories(catList);
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOrders({
        search,
        status,
        priceStatus,
        hasPdf,
        dateField,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        pageSize,
      });
      setOrders(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入訂單列表失敗');
    } finally {
      setLoading(false);
    }
  }, [search, status, priceStatus, hasPdf, dateField, dateFrom, dateTo, page]);

  useEffect(() => {
    void loadReferenceData().catch((err) => {
      setError(err instanceof Error ? err.message : '載入基礎資料失敗');
    });
  }, [loadReferenceData]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Support deep link from Dashboard (?orderId=..., ?action=new, or ?search=...)
  useEffect(() => {
    const orderId = searchParams.get('orderId');
    const action = searchParams.get('action');
    const querySearch = searchParams.get('search');

    if (orderId) {
      void fetchOrder(orderId)
        .then((ord) => {
          setDrawerOrder(ord);
          setDrawerOpen(true);
        })
        .catch(() => {});
      setSearchParams({}, { replace: true });
    } else if (action === 'new') {
      setEditingOrder(null);
      setFocusPdfOnOpen(false);
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    } else if (querySearch) {
      setSearchInput(querySearch);
      setSearch(querySearch);
      setPage(1);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleRefreshAll = async () => {
    await Promise.all([loadOrders(), refreshHealth()]);
  };

  const handleRematchAll = async () => {
    setRematching(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rematchUnmatchedOrders();
      await handleRefreshAll();
      setNotice(
        res.matchedItemsCount > 0
          ? `回溯配對完成：已配對 ${res.matchedItemsCount} 筆明細、更新 ${res.updatedOrdersCount} 張訂單金額與毛利（剩餘 ${res.remainingUnmatchedItems} 筆未配對）。`
          : `目前沒有新的可配對明細（尚有 ${res.remainingUnmatchedItems} 筆明細待至產品庫建立對應 SKU）。`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '回溯配對 SKU 失敗');
    } finally {
      setRematching(false);
    }
  };

  const handleDeleteOrder = async (order: OrderDto) => {
    const ok = window.confirm(`確定要刪除訂單「${order.orderNo}」及關聯 PDF 附件嗎？此動作無法復原。`);
    if (!ok) return;
    try {
      await deleteOrder(order.id);
      if (drawerOrder?.id === order.id) {
        setDrawerOpen(false);
        setDrawerOrder(null);
      }
      await handleRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除訂單失敗');
    }
  };

  const openCreateForm = (triggerPdfPicker: boolean) => {
    setEditingOrder(null);
    setFocusPdfOnOpen(triggerPdfPicker);
    setFormOpen(true);
  };

  const openEditForm = (order: OrderDto) => {
    setEditingOrder(order);
    setFocusPdfOnOpen(false);
    setFormOpen(true);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(search || status || priceStatus || hasPdf || dateFrom || dateTo);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">HKTV Mall 歷史訂單</h2>
          <p className="text-sm text-muted-foreground">
            管理商戶出貨運單、上傳與內嵌預覽 PDF，並關聯產品庫 SKU 估算每張單的營業額與毛利
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={rematching}
            onClick={() => void handleRematchAll()}
            title="依最新產品庫自動回溯配對所有歷史未配對 SKU 明細"
          >
            <Sparkles /> {rematching ? '回溯配對中...' : '回溯配對未配對 SKU'}
          </Button>
          <Button variant="outline" onClick={() => openCreateForm(true)}>
            <FileUp /> Upload PDF / 圖片建單
          </Button>
          <Button onClick={() => openCreateForm(false)}>
            <Plus /> 新增訂單
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-5 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <form
              className="flex flex-1 gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setSearch(searchInput);
              }}
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="搜尋訂單號、運單號、收件人、地址、SKU 編碼或品名..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Button type="submit" variant="secondary">
                搜尋
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="狀態篩選"
                className={selectClass}
                value={status}
                onChange={(e) => {
                  setPage(1);
                  setStatus(e.target.value as OrderStatus | '');
                }}
              >
                <option value="">全部狀態</option>
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="金額配對狀態篩選"
                className={selectClass}
                value={priceStatus}
                onChange={(e) => {
                  setPage(1);
                  setPriceStatus(e.target.value as PriceStatus | '');
                }}
              >
                <option value="">全部配對狀態</option>
                <option value="MATCHED">已依 SKU 估算</option>
                <option value="PARTIAL">部分未配對</option>
                <option value="UNMATCHED">待補 SKU</option>
                <option value="CONFIRMED">已核對帳單</option>
              </select>

              <select
                aria-label="PDF 附件篩選"
                className={selectClass}
                value={hasPdf}
                onChange={(e) => {
                  setPage(1);
                  setHasPdf(e.target.value as '' | 'true' | 'false');
                }}
              >
                <option value="">全部 PDF 狀態</option>
                <option value="true">已上傳 PDF</option>
                <option value="false">缺少 PDF</option>
              </select>

              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setStatus('');
                    setPriceStatus('');
                    setHasPdf('');
                    setDateFrom('');
                    setDateTo('');
                    setPage(1);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 清除
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-muted-foreground">日期篩選：</span>
            <select
              aria-label="日期篩選基準"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs shadow-xs"
              value={dateField}
              onChange={(e) => {
                setPage(1);
                setDateField(e.target.value as 'orderDate' | 'pickupDate' | 'deliveryDate');
              }}
            >
              <option value="orderDate">按客人下單日期</option>
              <option value="pickupDate">按取貨日期</option>
              <option value="deliveryDate">按送貨日期</option>
            </select>
            <Input
              type="date"
              className="h-8 w-36 text-xs"
              value={dateFrom}
              onChange={(e) => {
                setPage(1);
                setDateFrom(e.target.value);
              }}
            />
            <span className="text-muted-foreground">至</span>
            <Input
              type="date"
              className="h-8 w-36 text-xs"
              value={dateTo}
              onChange={(e) => {
                setPage(1);
                setDateTo(e.target.value);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Orders Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-16 text-center text-sm text-muted-foreground">載入訂單中...</div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <ShoppingBag className="mb-3 h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm font-medium">
                {hasFilters ? '找不到符合篩選條件的訂單' : '尚未建立任何 HKTV Mall 訂單'}
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                {hasFilters
                  ? '可以嘗試放寬搜尋字詞或清除篩選條件。'
                  : '點擊右上角「Upload PDF 建單」或「新增訂單」建立你的第一筆商戶出貨單（例如 H261207516674）。'}
              </p>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>訂單號 / 運單號</TableHead>
                    <TableHead>下單 / 取貨日期</TableHead>
                    <TableHead>收件人 / 地區</TableHead>
                    <TableHead>貨品明細</TableHead>
                    <TableHead className="text-right">預估總額 / 毛利</TableHead>
                    <TableHead>狀態</TableHead>
                    <TableHead className="text-center">PDF</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((ord) => {
                    const statusMeta = ORDER_STATUS_META[ord.status];
                    const priceMeta = PRICE_STATUS_META[ord.priceStatus];
                    const firstItem = ord.items?.[0];

                    return (
                      <TableRow
                        key={ord.id}
                        className="cursor-pointer"
                        onClick={() => {
                          setDrawerOrder(ord);
                          setDrawerOpen(true);
                        }}
                      >
                        <TableCell>
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-sm font-semibold">{ord.orderNo}</span>
                              {ord.handlingTag && (
                                <Badge variant="destructive" className="text-[10px] px-1.5">
                                  {ord.handlingTag}
                                </Badge>
                              )}
                            </div>
                            <p className="font-mono text-xs text-muted-foreground">
                              {ord.waybillNo ? `運單 ${ord.waybillNo}` : '無運單號'}
                              {ord.store ? ` · ${ord.store.name}` : ''}
                            </p>
                          </div>
                        </TableCell>

                        <TableCell className="text-xs space-y-0.5 whitespace-nowrap">
                          <p>
                            <span className="text-muted-foreground">下單：</span>
                            <span className="font-semibold text-foreground">
                              {formatShortDate(
                                ord.orderDate ?? deriveOrderDateFromOrderNo(ord.orderNo),
                              )}
                            </span>
                          </p>
                          <p>
                            <span className="text-muted-foreground">取貨：</span>
                            <span className="font-medium">{formatShortDate(ord.pickupDate)}</span>
                          </p>
                        </TableCell>

                        <TableCell className="text-xs">
                          <p className="font-medium">{ord.customerName ?? '—'}</p>
                          <p className="max-w-[180px] truncate text-muted-foreground">
                            {ord.deliveryDistrict || ord.shippingAddress || '—'}
                          </p>
                        </TableCell>

                        <TableCell className="text-xs">
                          <p className="max-w-[220px] truncate font-medium">
                            {firstItem?.product?.name ?? firstItem?.rawName ?? '—'}
                          </p>
                          <p className="text-muted-foreground">
                            {ord.itemCount ?? 0} 項 SKU · 共 {ord.totalQuantity ?? 0} 件
                          </p>
                        </TableCell>

                        <TableCell className="text-right tabular-nums">
                          <p className="font-semibold text-sm">{formatHKD(ord.totalAmount)}</p>
                          <div className="mt-0.5 flex items-center justify-end gap-1">
                            {typeof ord.estimatedProfit === 'number' ? (
                              <span
                                className={`text-[11px] font-medium ${
                                  ord.estimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                毛利 {formatHKD(ord.estimatedProfit)}
                              </span>
                            ) : (
                              <Badge variant={priceMeta.variant} className="text-[10px]">
                                {priceMeta.label}
                              </Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        </TableCell>

                        <TableCell className="text-center">
                          {ord.pdfUrl ? (
                            /\.(jpe?g|png|webp|gif)$/i.test(ord.pdfKey ?? ord.pdfFilename ?? '') ? (
                              <Badge variant="secondary" className="gap-1">
                                <ImageIcon className="h-3 w-3" /> 圖片
                              </Badge>
                            ) : (
                              <Badge variant="success" className="gap-1">
                                <FileText className="h-3 w-3" /> PDF
                              </Badge>
                            )
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        <TableCell
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="檢視詳情與預覽 PDF"
                              onClick={() => {
                                setDrawerOrder(ord);
                                setDrawerOpen(true);
                              }}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="編輯訂單"
                              onClick={() => openEditForm(ord)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              title="刪除訂單"
                              onClick={() => void handleDeleteOrder(ord)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {total > pageSize && (
                <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
                  <span>
                    共 {total} 筆訂單 · 第 {page} / {totalPages} 頁
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" /> 上一頁
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      下一頁 <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Order Create / Edit Dialog */}
      <OrderFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingOrder={editingOrder}
        stores={stores}
        products={products}
        categories={categories}
        focusPdfOnOpen={focusPdfOnOpen}
        onProductCreated={loadReferenceData}
        onSaved={async (saved) => {
          await handleRefreshAll();
          setDrawerOrder(saved);
          setDrawerOpen(true);
        }}
      />

      {/* Order Detail + Embedded PDF Preview Drawer */}
      <OrderDetailDrawer
        order={drawerOrder}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onEdit={(ord) => openEditForm(ord)}
        onDelete={(ord) => void handleDeleteOrder(ord)}
        onUpdated={async (updated) => {
          setDrawerOrder(updated);
          await handleRefreshAll();
        }}
      />
    </div>
  );
};
