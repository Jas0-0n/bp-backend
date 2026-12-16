import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Database,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { HealthResponse } from '@hktvmall-oms/shared';
import { useAuth } from '@/contexts/AuthContext';
import { fetchHealth } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ChangePasswordDialog } from '@/components/auth/ChangePasswordDialog';

const NAV_ITEMS = [
  { to: '/', label: '總覽儀表板', icon: LayoutDashboard, end: true },
  { to: '/orders', label: 'HKTV Mall 訂單', icon: ShoppingBag, end: false },
  { to: '/products', label: '產品庫 (SKU)', icon: Package, end: false },
];

const PAGE_TITLES: Record<string, string> = {
  '/': '總覽儀表板',
  '/orders': 'HKTV Mall 歷史訂單',
  '/products': '產品庫管理 (SKU)',
};

const STORAGE_LABELS = {
  local: 'Local 本機',
  s3: 'Neon / S3 雲端',
  gcs: 'GCP GCS',
} as const;

export interface AdminOutletContext {
  health: HealthResponse | null;
  healthError: string | null;
  loadingHealth: boolean;
  refreshHealth: () => Promise<void>;
}

export const AdminLayout = () => {
  const location = useLocation();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwdDialogOpen, setPwdDialogOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);

  const refreshHealth = async () => {
    setLoadingHealth(true);
    try {
      const data = await fetchHealth();
      setHealth(data);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : '無法連線到後端 API');
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void refreshHealth();
  }, []);

  const pageTitle = PAGE_TITLES[location.pathname] ?? 'HKTV Mall 訂單管理';
  const driverLabel = health ? STORAGE_LABELS[health.storage.driver] : '—';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-card">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-sm shadow-xs">
          HK
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">HKTV Mall OMS</p>
          <p className="truncate text-xs text-muted-foreground">商戶訂單管理後台</p>
        </div>
      </div>

      <Separator />

      <nav className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 space-y-2.5">
        <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-foreground">系統連線狀態</span>
            <button
              type="button"
              onClick={() => void refreshHealth()}
              className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title="重新檢查"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loadingHealth && 'animate-spin')} />
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Database className="h-3.5 w-3.5" /> PostgreSQL
            </span>
            {health?.database.connected ? (
              <Badge variant="success">已連線</Badge>
            ) : healthError ? (
              <Badge variant="destructive">API 離線</Badge>
            ) : (
              <Badge variant="warning">未連線</Badge>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <HardDrive className="h-3.5 w-3.5" /> 儲存驅動
            </span>
            <Badge variant="secondary">{driverLabel}</Badge>
          </div>
        </div>

        {user && (
          <div className="rounded-lg border p-2.5 text-xs space-y-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-7 flex-1 px-2 text-[11px]"
                onClick={() => setPwdDialogOpen(true)}
              >
                <KeyRound className="h-3 w-3" /> 改密碼
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                onClick={logout}
              >
                <LogOut className="h-3 w-3" /> 登出
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r md:block">{sidebarContent}</aside>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 border-r bg-card shadow-lg">
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 top-2.5"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-card/80 px-4 backdrop-blur-sm md:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="text-base font-semibold tracking-tight">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="success" className="hidden sm:inline-flex gap-1">
              <ShieldCheck className="h-3 w-3" /> v1.0 · 已啟用登入保護
            </Badge>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <Outlet
            context={
              {
                health,
                healthError,
                loadingHealth,
                refreshHealth,
              } satisfies AdminOutletContext
            }
          />
        </main>
      </div>

      <ChangePasswordDialog open={pwdDialogOpen} onOpenChange={setPwdDialogOpen} />
    </div>
  );
};
