import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { CategoryDto } from '@hktvmall-oms/shared';
import { createCategory, deleteCategory, updateCategory } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

const COLOR_SWATCHES = [
  '#10b981',
  '#8b5cf6',
  '#0ea5e9',
  '#d97706',
  '#be123c',
  '#ec4899',
  '#ca8a04',
  '#dc2626',
  '#6366f1',
  '#64748b',
];

const LEVEL_STYLES: Record<number, string> = {
  1: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  2: 'border-violet-200 bg-violet-50 text-violet-700',
  3: 'border-amber-200 bg-amber-50 text-amber-700',
  4: 'border-sky-200 bg-sky-50 text-sky-700',
};

interface CategoryTreeTabProps {
  categories: CategoryDto[];
  onRefresh: () => Promise<void>;
}

export const CategoryTreeTab = ({ categories, onRefresh }: CategoryTreeTabProps) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDto | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [color, setColor] = useState('#10b981');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const tree = useMemo(() => {
    const map = new Map<string, CategoryDto & { children: CategoryDto[] }>();
    for (const c of categories) {
      map.set(c.id, { ...c, children: [] });
    }
    const roots: (CategoryDto & { children: CategoryDto[] })[] = [];
    for (const node of map.values()) {
      if (node.parentId && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }, [categories]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const openCreateDialog = (targetParentId: string | null) => {
    setEditing(null);
    setParentId(targetParentId);
    setName('');
    setCode('');
    const siblings = categories.filter((c) => c.parentId === targetParentId);
    setSortOrder(String(siblings.length + 1));
    setColor(targetParentId ? (byId.get(targetParentId)?.color ?? '#64748b') : '#10b981');
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (cat: CategoryDto) => {
    setEditing(cat);
    setParentId(cat.parentId);
    setName(cat.name);
    setCode(cat.code ?? '');
    setSortOrder(String(cat.sortOrder));
    setColor(cat.color);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('請輸入分類名稱');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || null,
        parentId: parentId || null,
        sortOrder: Number(sortOrder) || 0,
        color,
        isActive: editing ? editing.isActive : true,
      };
      if (editing) {
        await updateCategory(editing.id, payload);
      } else {
        await createCategory(payload);
      }
      await onRefresh();
      setDialogOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '儲存分類失敗');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: CategoryDto) => {
    setActionError(null);
    const ok = window.confirm(`確定要刪除分類「${cat.name}」嗎？`);
    if (!ok) return;
    try {
      await deleteCategory(cat.id);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '刪除分類失敗');
    }
  };

  const targetLevel = parentId ? (byId.get(parentId)?.level ?? 1) + 1 : 1;

  // Eligible parent candidates (max level 3 so child <= level 4; exclude self & descendants when editing)
  const parentCandidates = useMemo(() => {
    return categories.filter((c) => {
      if (c.level >= 4) return false;
      if (editing && (c.id === editing.id || c.path.startsWith(editing.path))) {
        return false;
      }
      return true;
    });
  }, [categories, editing]);

  const renderNode = (node: CategoryDto & { children?: CategoryDto[] }, depth = 0) => {
    const children = node.children ?? [];
    const hasChildren = children.length > 0;
    const isCollapsed = !!collapsed[node.id];

    return (
      <div key={node.id}>
        <div
          className="group flex items-center justify-between gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-muted/50"
          style={{ paddingLeft: `${depth * 24 + 12}px` }}
        >
          <div className="flex min-w-0 items-center gap-2">
            {hasChildren ? (
              <button
                type="button"
                className="rounded p-0.5 text-muted-foreground hover:bg-muted cursor-pointer"
                onClick={() =>
                  setCollapsed((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                }
              >
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="inline-block w-5" />
            )}

            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: node.color }}
            />
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${LEVEL_STYLES[node.level] ?? LEVEL_STYLES[3]}`}
            >
              L{node.level}
            </span>
            <span className="truncate text-sm font-medium">{node.name}</span>
            {node.code && (
              <Badge variant="outline" className="font-mono text-[10px]">
                {node.code}
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">
              {node.productCount ?? 0} SKU
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-70 sm:group-hover:opacity-100">
            {node.level < 3 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => openCreateDialog(node.id)}
              >
                <FolderPlus className="h-3.5 w-3.5" />
                新增 L{node.level + 1}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => openEditDialog(node)}
              title="編輯分類"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={() => void handleDelete(node)}
              title="刪除分類"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div className="border-l border-border/60 ml-5">
            {children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">HKTV Mall 三級分類樹</CardTitle>
            <CardDescription>
              階層式管理 Level 1 → Level 2 → Level 3 分類；系統會自動維護 level、parentId 與子樹查詢 path。
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => openCreateDialog(null)}>
            <Plus className="h-4 w-4" /> 新增 Level 1 頂級分類
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {actionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {actionError}
            </div>
          )}

          {tree.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              目前尚未建立任何分類，請點擊右上角新增 Level 1 分類。
            </div>
          ) : (
            <div className="divide-y divide-border/40 rounded-lg border p-2">
              {tree.map((root) => renderNode(root, 0))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? '編輯分類' : `新增 Level ${targetLevel} 分類`}</DialogTitle>
            <DialogDescription>
              選擇上層分類後系統會自動計算所屬 Level（未選上層即為 Level 1）。
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="catParent">上層分類（Parent）</Label>
              <select
                id="catParent"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-ring"
                value={parentId ?? ''}
                onChange={(e) => setParentId(e.target.value || null)}
              >
                <option value="">（無上層 — 設為 Level 1 頂級分類）</option>
                {parentCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    [L{c.level}] {c.breadcrumb ?? c.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                將歸類為：<span className="font-medium text-foreground">Level {targetLevel}</span>
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="catName">分類名稱 *</Label>
              <Input
                id="catName"
                placeholder="例如：啤酒、威士忌 烈酒"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="catCode">HKTV 分類碼（選填）</Label>
                <Input
                  id="catCode"
                  placeholder="例如：AA110500"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="catSort">顯示排序</Label>
                <Input
                  id="catSort"
                  type="number"
                  min="0"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>標籤顏色</Label>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    className={`h-6 w-6 rounded-full border-2 transition-transform cursor-pointer ${
                      color.toLowerCase() === swatch ? 'scale-110 border-foreground' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
                <Input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="ml-auto h-8 w-24 font-mono text-xs"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? '儲存中...' : editing ? '儲存變更' : '建立分類'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
