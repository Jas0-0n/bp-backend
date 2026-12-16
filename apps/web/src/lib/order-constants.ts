import type { OrderStatus, PriceStatus } from '@hktvmall-oms/shared';
import type { BadgeProps } from '@/components/ui/badge';

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; variant: NonNullable<BadgeProps['variant']> }
> = {
  PENDING_PICKUP: { label: '待取貨', variant: 'warning' },
  SHIPPED: { label: '已取貨 / 派送中', variant: 'default' },
  DELIVERED: { label: '已送達', variant: 'success' },
  CANCELLED: { label: '已取消', variant: 'secondary' },
  RETURNED: { label: '已退貨', variant: 'destructive' },
};

export const PRICE_STATUS_META: Record<
  PriceStatus,
  { label: string; variant: NonNullable<BadgeProps['variant']> }
> = {
  UNMATCHED: { label: '待補 SKU', variant: 'destructive' },
  PARTIAL: { label: '部分未配對', variant: 'warning' },
  MATCHED: { label: '已依 SKU 估算', variant: 'success' },
  CONFIRMED: { label: '已核對帳單', variant: 'default' },
};

export const ORDER_STATUS_OPTIONS: Array<{ value: OrderStatus; label: string }> = [
  { value: 'PENDING_PICKUP', label: '待取貨' },
  { value: 'SHIPPED', label: '已取貨 / 派送中' },
  { value: 'DELIVERED', label: '已送達' },
  { value: 'CANCELLED', label: '已取消' },
  { value: 'RETURNED', label: '已退貨' },
];

export const formatHKD = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return '—';
  return `HKD ${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const formatShortDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
};

export const toDateInputValue = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};
