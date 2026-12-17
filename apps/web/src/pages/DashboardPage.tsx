import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  DollarSign,
  FileText,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  deriveOrderDateFromOrderNo,
  type DashboardPeriod,
  type DashboardSummaryDto,
} from '@hktvmall-oms/shared';
import type { AdminOutletContext } from '@/components/layout/AdminLayout';
import { fetchDashboardSummary } from '@/lib/api';
import {
  ORDER_STATUS_META,
  formatHKD,
  formatShortDate,
} from '@/lib/order-constants';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: string }> = [
  { value: 'all', label: '全部時間' },
  { value: 'month', label: '本月' },
  { value: '30d', label: '近 30 天' },
];

export const DashboardPage = () => {
  const navigate = useNavigate();
  const { health, healthError, loadingHealth, refreshHealth } =
    useOutletContext<AdminOutletContext>();

  const [period, setPeriod] = useState<DashboardPeriod>('all');
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const loadSummary = useCallback(async (targetPeriod: DashboardPeriod) => {
    setLoadingSummary(true);
    try {
      const data = await fetchDashboardSummary(targetPeriod);
      setSummary(data);
    } catch {
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(period);
  }, [loadSummary, period]);

  const handleRefresh = async () => {
    await Promise.all([refreshHealth(), loadSummary(period)]);
  };

  const metrics = summary?.metrics;
  const counts = summary?.counts ?? health?.database.counts;
  const topSkus = summary?.topSkus ?? [];
  const repeatAddresses = summary?.repeatAddresses ?? [];
  const maxSkuQty = topSkus.length > 0 ? Math.max(...topSkus.map((s) => s.totalQuantity), 1) : 1;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">商戶總覽儀表板</h2>
          <p className="text-sm text-muted-foreground">
            HKTV Mall 出貨訂單、Top Sale SKU 銷量、地址覆購分析與毛利概況
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border bg-card p-0.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                className={`rounded-sm px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  period === opt.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={loadingHealth || loadingSummary}
          >
            <RefreshCw className={loadingHealth || loadingSummary ? 'animate-spin' : ''} />
            重新整理
          </Button>
          <Button size="sm" asChild>
            <Link to="/orders?action=new">
              <Plus className="h-4 w-4" /> 新增訂單
            </Link>
          </Button>
        </div>
      </div>

      {/* 4 Merchant KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">訂單數 / 銷量</CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {metrics ? metrics.totalOrders : '—'}
              </span>
              {metrics && (
                <span className="text-xs font-medium text-muted-foreground">
                  共 {metrics.totalUnitsSold} 件
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              待取貨 {metrics?.pendingPickupOrders ?? 0} 單 · 已附 PDF {metrics?.ordersWithPdfCount ?? 0} 單
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">估算總營業額</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {metrics ? formatHKD(metrics.totalEstimatedRevenue) : '—'}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>不含取消／退貨</span>
              {(metrics?.unmatchedOrdersCount ?? 0) > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  {metrics?.unmatchedOrdersCount} 單待補 SKU
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">估算總毛利</CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {metrics ? formatHKD(metrics.totalEstimatedProfit) : '—'}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>成本 {metrics ? formatHKD(metrics.totalEstimatedCost) : '—'}</span>
              {metrics?.profitMarginPct !== null && metrics?.profitMarginPct !== undefined && (
                <Badge variant={metrics.profitMarginPct >= 0 ? 'success' : 'destructive'}>
                  毛利率 {metrics.profitMarginPct.toFixed(1)}%
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">地址覆購率</CardTitle>
            <Repeat className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {metrics?.repeatAddressRatePct !== null && metrics?.repeatAddressRatePct !== undefined
                  ? `${metrics.repeatAddressRatePct.toFixed(1)}%`
                  : '—'}
              </span>
              {metrics && metrics.repeatAddressesCount > 0 && (
                <Badge variant="success" className="text-[10px]">
                  {metrics.repeatOrdersCount} 張覆購單
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              覆購地址 {metrics?.repeatAddressesCount ?? 0} / 不重複地址 {metrics?.uniqueAddressesCount ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Status Breakdown Strip */}
      {summary && summary.metrics.totalOrders > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">訂單狀態分佈：</span>
          {summary.statusBreakdown.map(({ status, count }) => {
            const meta = ORDER_STATUS_META[status];
            return (
              <Badge key={status} variant={count > 0 ? meta.variant : 'outline'}>
                {meta.label}：{count}
              </Badge>
            );
          })}
        </div>
      )}

      {/* Analytics Row: Top Sale SKU + Repeat Purchase by Address */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Top Sale SKU */}
        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Award className="h-4 w-4 text-amber-500" />
                Top Sale SKU 排行
              </CardTitle>
              <CardDescription>
                依 HKTV Mall SKU ID 與產品庫銷量排序（點擊可直接檢視該 SKU 訂單）
              </CardDescription>
            </div>
            <Badge variant="outline" className="shrink-0 text-xs">
              Top {topSkus.length}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {topSkus.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-xs text-muted-foreground">
                此時間區間內尚無有效商品銷售紀錄
              </div>
            ) : (
              topSkus.map((sku, idx) => {
                const widthPct = Math.max(8, Math.round((sku.totalQuantity / maxSkuQty) * 100));
                const searchTarget = sku.skuCode ?? sku.name;
                return (
                  <button
                    key={sku.skuKey}
                    type="button"
                    onClick={() => navigate(`/orders?search=${encodeURIComponent(searchTarget)}`)}
                    className="w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/40 cursor-pointer space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 font-mono text-[11px] font-semibold ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800'
                                : idx === 1
                                  ? 'bg-slate-200 text-slate-800'
                                  : idx === 2
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          {sku.skuCode ? (
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {sku.skuCode}
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[10px]">
                              未辨識 SKU ID
                            </Badge>
                          )}
                          {!sku.productId && (
                            <Badge variant="warning" className="text-[10px]">
                              未建檔產品庫
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-sm font-medium">{sku.name}</p>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-bold">{sku.totalQuantity} 件</p>
                        <p className="text-[11px] text-muted-foreground">{sku.orderCount} 張單</p>
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/80 transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">{sku.categoryBreadcrumb ?? '尚未分類'}</span>
                      <span className="tabular-nums">
                        {sku.hasPriceData ? (
                          <>
                            營收 {formatHKD(sku.estimatedRevenue)}
                            {sku.estimatedProfit !== null && (
                              <span className="ml-1.5 text-emerald-700 font-medium">
                                · 毛利 {formatHKD(sku.estimatedProfit)}
                              </span>
                            )}
                          </>
                        ) : (
                          '待補售價'
                        )}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Repeat Purchase by Address */}
        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <MapPin className="h-4 w-4 text-indigo-600" />
                地址覆購追蹤（Repeat Buyers）
              </CardTitle>
              <CardDescription>
                以標準化收件地址驗證重複購買，並區分「同收件人」與「同大廈多收件人」
              </CardDescription>
            </div>
            <Badge variant="outline" className="shrink-0 text-xs">
              {repeatAddresses.length} 個覆購地址
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {repeatAddresses.length === 0 ? (
              <div className="rounded-lg border border-dashed px-4 py-10 text-center space-y-1.5">
                <Repeat className="mx-auto h-7 w-7 text-muted-foreground/40" />
                <p className="text-sm font-medium">目前尚無同一地址下單 ≥ 2 次的紀錄</p>
                <p className="text-xs text-muted-foreground">
                  已追蹤 {metrics?.uniqueAddressesCount ?? 0} 個不重複收件地址；累積更多運單 PDF
                  後，系統會自動標記重複下單的地址與常購 SKU。
                </p>
              </div>
            ) : (
              repeatAddresses.map((addr) => (
                <button
                  key={addr.addressKey}
                  type="button"
                  onClick={() =>
                    navigate(`/orders?search=${encodeURIComponent(addr.displayAddress)}`)
                  }
                  className="w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/40 cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={addr.sameCustomerRepeat ? 'success' : 'warning'}
                          className="text-[10px]"
                        >
                          {addr.sameCustomerRepeat ? '同收件人覆購' : '同地址多收件人'}
                        </Badge>
                        {addr.deliveryDistrict && (
                          <Badge variant="secondary" className="text-[10px]">
                            {addr.deliveryDistrict}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-medium leading-snug">{addr.displayAddress}</p>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm font-bold text-indigo-700">{addr.orderCount} 次下單</p>
                      <p className="text-[11px] text-muted-foreground">
                        共 {addr.totalQuantity} 件
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">
                      收件人：
                      {addr.customerNames.length > 0 ? addr.customerNames.join('、') : '未填寫'}
                    </span>
                    <span className="shrink-0 tabular-nums text-[11px]">
                      最近 {formatShortDate(addr.lastOrderDate)}
                      {addr.totalEstimatedRevenue > 0
                        ? ` · 累計 ${formatHKD(addr.totalEstimatedRevenue)}`
                        : ''}
                    </span>
                  </div>

                  {addr.topSkus.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[11px] text-muted-foreground">常購：</span>
                      {addr.topSkus.map((skuLabel) => (
                        <Badge
                          key={skuLabel}
                          variant="outline"
                          className="max-w-[160px] truncate font-mono text-[10px]"
                        >
                          {skuLabel}
                        </Badge>
                      ))}
                    </div>
                  )}
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent 5 Orders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">最近 5 筆訂單</CardTitle>
            <CardDescription>點擊任一訂單可直接打開詳情與內嵌 PDF 預覽</CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/orders">
              查看全部訂單 <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {!summary || summary.recentOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-4">
              <ShoppingBag className="mb-2 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm font-medium">目前尚無訂單紀錄</p>
              <p className="mt-1 text-xs text-muted-foreground">
                前往「HKTV Mall 訂單」建立第一筆訂單並上傳出貨單 PDF。
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>訂單號 / 運單號</TableHead>
                  <TableHead>下單 / 取貨日期</TableHead>
                  <TableHead>收件人 / 地區</TableHead>
                  <TableHead className="text-right">預估總額</TableHead>
                  <TableHead>狀態</TableHead>
                  <TableHead className="text-center">PDF</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.recentOrders.map((ord) => {
                  const statusMeta = ORDER_STATUS_META[ord.status];
                  return (
                    <TableRow
                      key={ord.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/orders?orderId=${ord.id}`)}
                    >
                      <TableCell>
                        <p className="font-mono text-sm font-semibold">{ord.orderNo}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {ord.waybillNo ?? '—'}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap space-y-0.5">
                        <p className="font-medium text-foreground">
                          下單 {formatShortDate(ord.orderDate ?? deriveOrderDateFromOrderNo(ord.orderNo))}
                        </p>
                        <p className="text-muted-foreground">
                          取貨 {formatShortDate(ord.pickupDate)}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium">{ord.customerName ?? '—'}</p>
                        <p className="text-muted-foreground">
                          {ord.deliveryDistrict ?? ord.shippingAddress ?? '—'}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-sm">
                        {formatHKD(ord.totalAmount)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        {ord.pdfUrl ? (
                          <FileText className="mx-auto h-4 w-4 text-emerald-600" />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Compact System Health Card */}
      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm">
            <Database className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="font-medium">NestJS 後端 API & Neon PostgreSQL</p>
              <p className="text-xs text-muted-foreground">
                {health?.database.connected
                  ? `連線正常 · 儲存驅動：${health.storage.driver === 'gcs' ? 'GCP Cloud Storage' : health.storage.driver === 's3' ? 'Neon / S3 雲端儲存' : 'Local 本機'} · 產品庫：${counts?.products ?? 0} SKU / ${counts?.categories ?? 0} 分類 · 商戶數：${counts?.stores ?? 0}`
                  : healthError
                    ? `無法連上後端 API：${healthError}`
                    : `資料庫未連線：${health?.database.error ?? '請檢查 DATABASE_URL'}`}
              </p>
            </div>
          </div>
          {health?.database.connected ? (
            <Badge variant="success" className="gap-1 self-start sm:self-center">
              <CheckCircle2 className="h-3.5 w-3.5" /> 系統運作正常
            </Badge>
          ) : (
            <Badge variant="warning" className="gap-1 self-start sm:self-center">
              <AlertTriangle className="h-3.5 w-3.5" /> 連線異常
            </Badge>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
