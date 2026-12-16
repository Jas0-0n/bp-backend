import { Link, useOutletContext } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  Database,
  Package,
  ShoppingBag,
  Tags,
  Store,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import type { AdminOutletContext } from '@/components/layout/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const DashboardPage = () => {
  const { health, healthError, loadingHealth, refreshHealth } =
    useOutletContext<AdminOutletContext>();

  const counts = health?.database.counts;

  const kpis = [
    {
      label: '歷史訂單數',
      value: counts ? String(counts.orders) : '—',
      sub: 'HKTV Mall 商戶出貨單',
      icon: ShoppingBag,
    },
    {
      label: '產品庫 (SKU)',
      value: counts ? String(counts.products) : '—',
      sub: '已建檔商品主檔',
      icon: Package,
    },
    {
      label: '三級分類節點',
      value: counts ? String(counts.categories) : '—',
      sub: 'Level 1 / 2 / 3 分類樹',
      icon: Tags,
    },
    {
      label: '已連結商戶',
      value: counts ? String(counts.stores) : '—',
      sub: '飲勝 Wine & Spirits 等',
      icon: Store,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">歡迎回來</h2>
          <p className="text-sm text-muted-foreground">
            HKTV Mall 商戶訂單與產品 SKU 管理後台（Monorepo + NestJS + Neon PostgreSQL）
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refreshHealth()} disabled={loadingHealth}>
            <RefreshCw className={loadingHealth ? 'animate-spin' : ''} />
            重新檢測連線
          </Button>
          <Button size="sm" asChild>
            <Link to="/products">
              管理產品庫 (SKU) <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map(({ label, value, sub, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{value}</div>
              <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* System health panel */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">系統狀態檢查</CardTitle>
              <CardDescription>確認前後端通訊、Neon PostgreSQL 與 StorageService 狀態</CardDescription>
            </div>
            {health?.database.connected ? (
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> 全部就緒
              </Badge>
            ) : (
              <Badge variant="warning" className="gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> 待啟動資料庫或後端
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="font-medium">NestJS 後端 API & Neon PostgreSQL</p>
                <p className="text-xs text-muted-foreground">
                  {health?.database.connected
                    ? `連線正常（最後檢查：${new Date(health.timestamp).toLocaleTimeString('zh-HK')}）`
                    : healthError
                      ? `無法連上後端 API：${healthError}`
                      : `資料庫尚未連線：${health?.database.error ?? '請確認 DATABASE_URL 設定'}`}
                </p>
              </div>
            </div>
            <Badge variant={health?.database.connected ? 'success' : 'warning'}>
              {health?.database.connected ? 'Connected' : 'Pending'}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
