import { Package, Plus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function ProductsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">產品庫管理 (SKU)</h2>
          <p className="text-sm text-muted-foreground">
            建立常用商品 SKU、參考價格、分類與產品圖片，供訂單明細直接配對
          </p>
        </div>
        <Button disabled>
          <Plus /> 新增產品 SKU
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">SKU 主檔列表</CardTitle>
              <CardDescription>Stage 2 將在此實作產品 CRUD、分類管理與圖片上傳</CardDescription>
            </div>
            <Badge variant="secondary">Stage 2 即將開發</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
            <Package className="mb-3 h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm font-medium">產品庫介面已預留完成（下一步 Stage 2 開發）</p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              資料庫的 categories 與 products 資料表結構已在 Stage 1 就緒，並已預留 hktvAliases 欄位供日後 PDF 自動配對。
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
