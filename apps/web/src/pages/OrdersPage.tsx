import { FileUp, Plus, ShoppingBag } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export const OrdersPage = () => {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">HKTV Mall 歷史訂單</h2>
          <p className="text-sm text-muted-foreground">
            管理歷史訂單紀錄、上傳與預覽訂單 PDF，並自動關聯產品庫 SKU 明細
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled>
            <FileUp /> Upload PDF
          </Button>
          <Button disabled>
            <Plus /> 新增訂單
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">訂單列表</CardTitle>
              <CardDescription>Stage 3 將在此實作搜尋篩選、新增表單、Upload PDF 與側滑詳情抽屜</CardDescription>
            </div>
            <Badge variant="secondary">Stage 3 預備</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
            <ShoppingBag className="mb-3 h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm font-medium">尚未建立訂單功能（即將在 Stage 3 上線）</p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              資料庫的 orders 與 order_items 資料表結構已在 Stage 1 就緒，包含當時購買單價快照與 PDF 檔案關聯欄位。
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
