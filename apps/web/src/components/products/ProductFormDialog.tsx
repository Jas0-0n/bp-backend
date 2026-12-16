import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import type { CategoryDto, ProductDto } from '@hktvmall-oms/shared';
import {
  createProduct,
  deleteProductImage,
  updateProduct,
  uploadProductImage,
} from '@/lib/api';
import { resolveFileUrl } from '@/lib/auth-storage';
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
import { Badge } from '@/components/ui/badge';
import { CategoryCascader } from './CategoryCascader';

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CategoryDto[];
  editingProduct: ProductDto | null;
  initialValues?: {
    skuCode?: string;
    name?: string;
  } | null;
  onSaved: (savedProduct: ProductDto) => Promise<void> | void;
}

export const ProductFormDialog = ({
  open,
  onOpenChange,
  categories,
  editingProduct,
  initialValues = null,
  onSaved,
}: ProductFormDialogProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [skuCode, setSkuCode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [defaultPrice, setDefaultPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [aliases, setAliases] = useState<string[]>([]);
  const [aliasInput, setAliasInput] = useState('');

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingFile(null);
    setRemoveExistingImage(false);
    setAliasInput('');

    if (editingProduct) {
      setSkuCode(editingProduct.skuCode);
      setName(editingProduct.name);
      setBrand(editingProduct.brand ?? '');
      setCategoryId(editingProduct.categoryId);
      setDefaultPrice(String(editingProduct.defaultPrice));
      setCostPrice(editingProduct.costPrice !== null ? String(editingProduct.costPrice) : '');
      setUnit(editingProduct.unit ?? '');
      setNotes(editingProduct.notes ?? '');
      setIsActive(editingProduct.isActive);
      setAliases(editingProduct.hktvAliases ?? []);
      setPreviewUrl(resolveFileUrl(editingProduct.imageUrl));
    } else {
      setSkuCode(initialValues?.skuCode ?? '');
      setName(initialValues?.name ?? '');
      setBrand('');
      setCategoryId(null);
      setDefaultPrice('');
      setCostPrice('');
      setUnit('');
      setNotes('');
      setIsActive(true);
      setAliases([]);
      setPreviewUrl(null);
    }
  }, [open, editingProduct, initialValues]);

  useEffect(() => {
    if (!pendingFile) return;
    const objectUrl = URL.createObjectURL(pendingFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [pendingFile]);

  const marginInfo = useMemo(() => {
    const sell = Number(defaultPrice);
    const cost = costPrice.trim() === '' ? null : Number(costPrice);
    if (cost === null || Number.isNaN(sell) || Number.isNaN(cost) || sell <= 0) {
      return null;
    }
    const profit = sell - cost;
    const pct = (profit / sell) * 100;
    return { profit, pct };
  }, [defaultPrice, costPrice]);

  const handleAddAlias = () => {
    const trimmed = aliasInput.trim();
    if (!trimmed) return;
    if (!aliases.includes(trimmed)) {
      setAliases((prev) => [...prev, trimmed]);
    }
    setAliasInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!skuCode.trim()) {
      setError('請輸入 SKU 編碼');
      return;
    }
    if (!name.trim()) {
      setError('請輸入產品名稱');
      return;
    }
    const parsedPrice = Number(defaultPrice);
    if (defaultPrice.trim() === '' || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setError('請輸入有效的標準售價');
      return;
    }
    const parsedCost = costPrice.trim() === '' ? null : Number(costPrice);
    if (parsedCost !== null && (Number.isNaN(parsedCost) || parsedCost < 0)) {
      setError('成本價必須為非負數字');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        skuCode: skuCode.trim(),
        name: name.trim(),
        brand: brand.trim() || null,
        categoryId,
        defaultPrice: parsedPrice,
        costPrice: parsedCost,
        unit: unit.trim() || null,
        hktvAliases: aliases,
        notes: notes.trim() || null,
        isActive,
      };

      let finalProduct = editingProduct
        ? await updateProduct(editingProduct.id, payload)
        : await createProduct(payload);

      if (pendingFile) {
        finalProduct = await uploadProductImage(finalProduct.id, pendingFile);
      } else if (removeExistingImage && editingProduct?.imageKey) {
        finalProduct = await deleteProductImage(finalProduct.id);
      }

      await onSaved(finalProduct);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存產品失敗');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editingProduct ? '編輯產品 SKU' : '新增產品 SKU'}</DialogTitle>
          <DialogDescription>
            設定產品主檔資訊、三級分類、標準售價與成本價，供 HKTV Mall 訂單自動配對與計算毛利。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Image upload row */}
          <div className="flex flex-col gap-4 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background">
              {previewUrl && !removeExistingImage ? (
                <img src={previewUrl} alt="產品預覽" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-6 w-6 text-muted-foreground/60" />
              )}
            </div>
            <div className="flex-1 space-y-1.5">
              <p className="text-sm font-medium">產品縮圖（選填）</p>
              <p className="text-xs text-muted-foreground">
                支援 JPG / PNG / WebP，大小上限 5MB。目前將透過 StorageService 儲存。
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPendingFile(file);
                      setRemoveExistingImage(false);
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {previewUrl && !removeExistingImage ? '更換圖片' : '選擇圖片'}
                </Button>
                {(previewUrl && !removeExistingImage) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setPendingFile(null);
                      setPreviewUrl(null);
                      setRemoveExistingImage(true);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> 移除
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Core SKU + Name */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="skuCode">SKU 編碼 *</Label>
              <Input
                id="skuCode"
                placeholder="例如：1145_275mLx6"
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                對應 HKTV Mall 運單貨品前綴括號內的編碼
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brand">品牌</Label>
              <Input
                id="brand"
                placeholder="例如：BAR PACIFIC"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="name">產品名稱 *</Label>
              <Input
                id="name"
                placeholder="例如：荔枝味手工精釀啤酒 6支原箱"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="unit">規格 / 單位</Label>
              <Input
                id="unit"
                placeholder="275ml x 6支"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>

          {/* 3-level category cascader */}
          <div className="space-y-1.5">
            <Label>HKTV Mall 三級分類（Level 1 → Level 2 → Level 3）</Label>
            <CategoryCascader
              categories={categories}
              value={categoryId}
              onChange={setCategoryId}
            />
          </div>

          {/* Pricing + cost + live gross margin */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="defaultPrice">標準售價 (HKD) *</Label>
              <Input
                id="defaultPrice"
                type="number"
                step="0.01"
                min="0"
                placeholder="例如：128.00"
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="costPrice">成本價 (HKD，選填)</Label>
                {marginInfo && (
                  <Badge variant={marginInfo.profit >= 0 ? 'success' : 'destructive'}>
                    毛利 HKD {marginInfo.profit.toFixed(2)}（{marginInfo.pct.toFixed(1)}%）
                  </Badge>
                )}
              </div>
              <Input
                id="costPrice"
                type="number"
                step="0.01"
                min="0"
                placeholder="例如：72.00"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>
          </div>

          {/* HKTV Aliases */}
          <div className="space-y-1.5">
            <Label htmlFor="aliasInput">HKTV Mall 對應品名別名（供 Stage 4 兜底配對）</Label>
            <div className="flex gap-2">
              <Input
                id="aliasInput"
                placeholder="輸入別名後按 Enter 或點擊新增"
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddAlias();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={handleAddAlias}>
                <Plus className="h-4 w-4" /> 新增
              </Button>
            </div>
            {aliases.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {aliases.map((alias) => (
                  <Badge key={alias} variant="secondary" className="gap-1 pr-1">
                    <span className="max-w-[260px] truncate">{alias}</span>
                    <button
                      type="button"
                      className="rounded-full p-0.5 hover:bg-black/10 cursor-pointer"
                      onClick={() => setAliases((prev) => prev.filter((a) => a !== alias))}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {/* Notes + Active toggle */}
          <div className="space-y-1.5">
            <Label htmlFor="notes">備註</Label>
            <Textarea
              id="notes"
              placeholder="例如：易碎酒類、原箱出貨備註..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            <span>啟用此 SKU（停用後仍會保留歷史訂單關聯，不會出現在新增訂單預設選項）</span>
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? '儲存中...' : editingProduct ? '儲存變更' : '建立 SKU'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
