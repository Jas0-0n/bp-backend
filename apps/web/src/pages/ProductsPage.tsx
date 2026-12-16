import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  FolderTree,
  Image as ImageIcon,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { CategoryDto, ProductDto } from '@hktvmall-oms/shared';
import type { AdminOutletContext } from '@/components/layout/AdminLayout';
import { deleteProduct, fetchCategories, fetchProducts } from '@/lib/api';
import { resolveFileUrl } from '@/lib/auth-storage';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CategoryCascader } from '@/components/products/CategoryCascader';
import { ProductFormDialog } from '@/components/products/ProductFormDialog';
import { CategoryTreeTab } from '@/components/products/CategoryTreeTab';

const formatHKD = (val: number): string =>
  `HKD ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const ProductsPage = () => {
  const { refreshHealth } = useOutletContext<AdminOutletContext>();

  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'' | 'true' | 'false'>('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDto | null>(null);

  const loadCategories = useCallback(async () => {
    const list = await fetchCategories(false);
    setCategories(list);
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchProducts({
        search,
        categoryId: filterCategoryId ?? undefined,
        isActive: filterStatus,
        page,
        pageSize,
      });
      setProducts(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入產品列表失敗');
    } finally {
      setLoading(false);
    }
  }, [search, filterCategoryId, filterStatus, page]);

  useEffect(() => {
    void loadCategories().catch((err) => {
      setError(err instanceof Error ? err.message : '載入分類失敗');
    });
  }, [loadCategories]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const handleRefreshAll = async () => {
    await Promise.all([loadCategories(), loadProducts(), refreshHealth()]);
  };

  const handleDeleteProduct = async (product: ProductDto) => {
    const ok = window.confirm(
      `確定要刪除 SKU「${product.skuCode} — ${product.name}」嗎？（若已有歷史訂單引用將自動改為停用）`,
    );
    if (!ok) return;
    try {
      await deleteProduct(product.id);
      await handleRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除產品失敗');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(search || filterCategoryId || filterStatus);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">產品庫管理 (SKU)</h2>
          <p className="text-sm text-muted-foreground">
            管理商品 SKU、三級分類、標準售價與成本價，並上傳產品縮圖供 HKTV Mall 訂單配對
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingProduct(null);
            setDialogOpen(true);
          }}
        >
          <Plus /> 新增產品 SKU
        </Button>
      </div>

      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">
            <Package className="h-4 w-4" />
            產品 SKU 列表
            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[11px]">
              {total}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="categories">
            <FolderTree className="h-4 w-4" />
            三級分類樹管理
            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[11px]">
              {categories.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: SKU List */}
        <TabsContent value="products" className="space-y-4">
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
                      placeholder="搜尋 SKU 編碼（如 1145_275mLx6）、品名、品牌或別名..."
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      className="pl-8"
                    />
                  </div>
                  <Button type="submit" variant="secondary">
                    搜尋
                  </Button>
                </form>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="啟用狀態篩選"
                    className="h-9 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-ring"
                    value={filterStatus}
                    onChange={(e) => {
                      setPage(1);
                      setFilterStatus(e.target.value as '' | 'true' | 'false');
                    }}
                  >
                    <option value="">全部狀態</option>
                    <option value="true">僅顯示啟用</option>
                    <option value="false">僅顯示停用</option>
                  </select>

                  {hasFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSearchInput('');
                        setSearch('');
                        setFilterCategoryId(null);
                        setFilterStatus('');
                        setPage(1);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> 清除篩選
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  按三級分類篩選（選大類自動涵蓋子分類）：
                </span>
                <CategoryCascader
                  compact
                  categories={categories}
                  value={filterCategoryId}
                  onChange={(id) => {
                    setPage(1);
                    setFilterCategoryId(id);
                  }}
                />
              </div>
            </CardContent>
          </Card>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Product Table */}
          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="py-16 text-center text-sm text-muted-foreground">載入中...</div>
              ) : products.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <Package className="mb-3 h-10 w-10 text-muted-foreground/40" />
                  <p className="text-sm font-medium">
                    {hasFilters ? '找不到符合篩選條件的產品 SKU' : '尚未建立任何產品 SKU'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    {hasFilters
                      ? '可以嘗試調整搜尋關鍵字或清除分類篩選。'
                      : '點擊右上角「新增產品 SKU」建立你的第一個商品（例如 1145_275mLx6）。'}
                  </p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">縮圖</TableHead>
                        <TableHead>SKU 編碼</TableHead>
                        <TableHead>產品名稱 / 品牌</TableHead>
                        <TableHead>分類階層</TableHead>
                        <TableHead className="text-right">標準售價</TableHead>
                        <TableHead className="text-right">成本 / 毛利率</TableHead>
                        <TableHead>狀態</TableHead>
                        <TableHead className="text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {products.map((p) => {
                        const hasCost = p.costPrice !== null;
                        const profit = hasCost ? p.defaultPrice - p.costPrice! : null;
                        const marginPct =
                          profit !== null && p.defaultPrice > 0
                            ? (profit / p.defaultPrice) * 100
                            : null;

                        return (
                          <TableRow key={p.id}>
                            <TableCell>
                              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-md border bg-muted/30">
                                {p.imageUrl ? (
                                  <img
                                    src={resolveFileUrl(p.imageUrl) ?? undefined}
                                    alt={p.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <ImageIcon className="h-4 w-4 text-muted-foreground/50" />
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="font-mono text-xs">
                                {p.skuCode}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <div className="min-w-[200px]">
                                <p className="font-medium leading-snug">{p.name}</p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                  {p.brand && <span>{p.brand}</span>}
                                  {p.brand && p.unit && <span>·</span>}
                                  {p.unit && <span>{p.unit}</span>}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              {p.categoryBreadcrumb ? (
                                <div className="inline-flex items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 text-xs">
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor: p.category?.color ?? '#64748b',
                                    }}
                                  />
                                  <span className="max-w-[220px] truncate">
                                    {p.categoryBreadcrumb}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">未分類</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatHKD(p.defaultPrice)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {hasCost ? (
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="text-xs text-muted-foreground">
                                    {formatHKD(p.costPrice!)}
                                  </span>
                                  {marginPct !== null && (
                                    <Badge
                                      variant={marginPct >= 0 ? 'success' : 'destructive'}
                                      className="text-[11px]"
                                    >
                                      {marginPct >= 0 ? '+' : ''}
                                      {marginPct.toFixed(1)}%
                                    </Badge>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">未填寫</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant={p.isActive ? 'success' : 'secondary'}>
                                {p.isActive ? '啟用' : '停用'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setDialogOpen(true);
                                  }}
                                  title="編輯"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                  onClick={() => void handleDeleteProduct(p)}
                                  title="刪除"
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
                        共 {total} 筆 SKU · 第 {page} / {totalPages} 頁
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
        </TabsContent>

        {/* Tab 2: 3-Level Category Tree */}
        <TabsContent value="categories">
          <CategoryTreeTab categories={categories} onRefresh={handleRefreshAll} />
        </TabsContent>
      </Tabs>

      <ProductFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        categories={categories}
        editingProduct={editingProduct}
        onSaved={handleRefreshAll}
      />
    </div>
  );
}
