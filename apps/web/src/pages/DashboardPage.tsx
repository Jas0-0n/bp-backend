import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  DollarSign,
  FileText,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import type { DashboardSummaryDto } from '@hktvmall-oms/shared';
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

export const DashboardPage = () => {
  const navigate = useNavigate();
  const { health, healthError, loadingHealth, refreshHealth } =
    useOutletContext<AdminOutletContext>();

  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const data = await fetchDashboardSummary();
      setSummary(data);
    } catch {
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleRefresh = async () => {
    await Promise.all([refreshHealth(), loadSummary()]);
  };

  const metrics = summary?.metrics;
  const counts = summary?.counts ?? health?.database.counts;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">商戶總覽儀表板</h2>
          <p className="text-sm text-muted-foreground">
            HKTV Mall 出貨訂單、估算營業額與毛利即時概況
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            <CardTitle className="text-sm font-medium text-muted-foreground">總訂單數</CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {metrics ? metrics.totalOrders : '—'}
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
            <p className="mt-1 text-xs text-muted-foreground">
              依 SKU 售價快照彙總（不含取消／退貨）
            </p>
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
            <CardTitle className="text-sm font-medium text-muted-foreground">產品庫 / 待配對</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {counts ? `${counts.products} SKU` : '—'}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{counts?.categories ?? 0} 分類節點</span>
              {(metrics?.unmatchedOrdersCount ?? 0) > 0 && (
                <Badge variant="warning">
                  {metrics?.unmatchedOrdersCount} 單待補 SKU
                </Badge>
              )}
            </div>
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
                  <TableHead>送貨日期</TableHead>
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
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatShortDate(ord.deliveryDate)}
                        {ord.deliveryTimeSlot ? ` ${ord.deliveryTimeSlot}` : ''}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium">{ord.customerName ?? '—'}</p>
                        <p className="text-muted-foreground">{ord.deliveryDistrict ?? '—'}</p>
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
                  ? `連線正常 · 儲存驅動：${health.storage.driver === 'gcs' ? 'GCP Cloud Storage' : health.storage.driver === 's3' ? 'Neon / S3 雲端儲存' : 'Local 本機'} · 商戶數：${counts?.stores ?? 0}`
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
