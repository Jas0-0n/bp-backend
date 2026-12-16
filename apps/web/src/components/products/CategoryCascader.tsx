import { useMemo } from 'react';
import type { CategoryDto } from '@hktvmall-oms/shared';
import { cn } from '@/lib/utils';

interface CategoryCascaderProps {
  categories: CategoryDto[];
  value: string | null;
  onChange: (categoryId: string | null) => void;
  compact?: boolean;
  className?: string;
}

const selectBaseClass =
  'h-9 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export const CategoryCascader = ({
  categories,
  value,
  onChange,
  compact = false,
  className,
}: CategoryCascaderProps) => {
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Derive selected L1, L2, L3 ids from current categoryId value
  const { l1Id, l2Id, l3Id } = useMemo(() => {
    if (!value) return { l1Id: '', l2Id: '', l3Id: '' };
    const chain: CategoryDto[] = [];
    let cur = byId.get(value);
    let guard = 0;
    while (cur && guard < 6) {
      chain.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      guard++;
    }
    return {
      l1Id: chain[0]?.id ?? '',
      l2Id: chain[1]?.id ?? '',
      l3Id: chain[2]?.id ?? '',
    };
  }, [byId, value]);

  const l1Options = useMemo(
    () => categories.filter((c) => c.level === 1),
    [categories],
  );
  const l2Options = useMemo(
    () => (l1Id ? categories.filter((c) => c.parentId === l1Id) : []),
    [categories, l1Id],
  );
  const l3Options = useMemo(
    () => (l2Id ? categories.filter((c) => c.parentId === l2Id) : []),
    [categories, l2Id],
  );

  return (
    <div
      className={cn(
        compact ? 'flex flex-wrap items-center gap-2' : 'grid grid-cols-1 gap-2 sm:grid-cols-3',
        className,
      )}
    >
      <select
        aria-label="Level 1 分類"
        className={cn(selectBaseClass, compact ? 'min-w-[130px]' : 'w-full')}
        value={l1Id}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next || null);
        }}
      >
        <option value="">{compact ? '全部 Level 1' : '選擇 Level 1（大類）'}</option>
        {l1Options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <select
        aria-label="Level 2 分類"
        className={cn(selectBaseClass, compact ? 'min-w-[130px]' : 'w-full')}
        value={l2Id}
        disabled={!l1Id || l2Options.length === 0}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next || l1Id || null);
        }}
      >
        <option value="">
          {!l1Id
            ? 'Level 2'
            : l2Options.length === 0
              ? '無 Level 2'
              : compact
                ? '全部 Level 2'
                : '選擇 Level 2（中類）'}
        </option>
        {l2Options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <select
        aria-label="Level 3 分類"
        className={cn(selectBaseClass, compact ? 'min-w-[140px]' : 'w-full')}
        value={l3Id}
        disabled={!l2Id || l3Options.length === 0}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next || l2Id || l1Id || null);
        }}
      >
        <option value="">
          {!l2Id
            ? 'Level 3'
            : l3Options.length === 0
              ? '無 Level 3'
              : compact
                ? '全部 Level 3'
                : '選擇 Level 3（細類）'}
        </option>
        {l3Options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}
