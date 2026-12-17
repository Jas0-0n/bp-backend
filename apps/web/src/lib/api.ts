import type {
  AuthResponseDto,
  AuthStatusDto,
  AuthUserDto,
  CategoryDto,
  ChangePasswordInput,
  CreateCategoryInput,
  CreateOrderInput,
  CreateProductInput,
  DashboardPeriod,
  DashboardSummaryDto,
  HealthResponse,
  LoginInput,
  OrderDto,
  OrderStatus,
  PaginatedOrdersResponse,
  PaginatedProductsResponse,
  ParsedWaybillDto,
  PriceStatus,
  ProductDto,
  RematchResultDto,
  SetupAdminInput,
  StoreDto,
  UpdateCategoryInput,
  UpdateOrderInput,
  UpdateProductInput,
} from '@hktvmall-oms/shared';
import { getAuthToken } from '@/lib/auth-storage';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

const request = async <T>(
  path: string,
  init?: RequestInit,
  options?: { skipAuthEvent?: boolean },
): Promise<T> => {
  const token = getAuthToken();
  const headers = new Headers(init?.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401 && !options?.skipAuthEvent) {
      window.dispatchEvent(new CustomEvent('oms:unauthorized'));
    }

    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) {
        message = body.message[0] ?? message;
      } else if (typeof body.message === 'string') {
        message = body.message;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
};

// --- Auth ---
export const fetchAuthStatus = (): Promise<AuthStatusDto> =>
  request<AuthStatusDto>('/auth/status', undefined, { skipAuthEvent: true });

export const setupAdmin = (input: SetupAdminInput): Promise<AuthResponseDto> =>
  request<AuthResponseDto>(
    '/auth/setup',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    { skipAuthEvent: true },
  );

export const login = (input: LoginInput): Promise<AuthResponseDto> =>
  request<AuthResponseDto>(
    '/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    { skipAuthEvent: true },
  );

export const fetchMe = (): Promise<AuthUserDto> =>
  request<AuthUserDto>('/auth/me', undefined, { skipAuthEvent: true });

export const changePassword = (input: ChangePasswordInput): Promise<{ updated: true }> =>
  request<{ updated: true }>('/auth/password', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

// --- Health & Dashboard & Stores ---
export const fetchHealth = (): Promise<HealthResponse> =>
  request<HealthResponse>('/health', undefined, { skipAuthEvent: true });

export const fetchDashboardSummary = (
  period: DashboardPeriod = 'all',
): Promise<DashboardSummaryDto> =>
  request<DashboardSummaryDto>(`/dashboard/summary?period=${encodeURIComponent(period)}`);

export const fetchStores = (): Promise<StoreDto[]> => request<StoreDto[]>('/stores');

// --- Categories ---
export const fetchCategories = (tree = false): Promise<CategoryDto[]> =>
  request<CategoryDto[]>(`/categories${tree ? '?tree=true' : ''}`);

export const createCategory = (input: CreateCategoryInput): Promise<CategoryDto> =>
  request<CategoryDto>('/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const updateCategory = (id: string, input: UpdateCategoryInput): Promise<CategoryDto> =>
  request<CategoryDto>(`/categories/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const deleteCategory = (id: string): Promise<{ deleted: true }> =>
  request<{ deleted: true }>(`/categories/${id}`, {
    method: 'DELETE',
  });

// --- Products ---
export const fetchProducts = (params: {
  search?: string;
  categoryId?: string;
  isActive?: 'true' | 'false' | '';
  page?: number;
  pageSize?: number;
}): Promise<PaginatedProductsResponse> => {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.isActive) qs.set('isActive', params.isActive);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const query = qs.toString();
  return request<PaginatedProductsResponse>(`/products${query ? `?${query}` : ''}`);
};

export const createProduct = (input: CreateProductInput): Promise<ProductDto> =>
  request<ProductDto>('/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const updateProduct = (id: string, input: UpdateProductInput): Promise<ProductDto> =>
  request<ProductDto>(`/products/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const deleteProduct = (
  id: string,
): Promise<{ deleted: true; softDisabled?: boolean }> =>
  request<{ deleted: true; softDisabled?: boolean }>(`/products/${id}`, {
    method: 'DELETE',
  });

export const uploadProductImage = (id: string, file: File): Promise<ProductDto> => {
  const form = new FormData();
  form.append('file', file);
  return request<ProductDto>(`/products/${id}/image`, {
    method: 'POST',
    body: form,
  });
};

export const deleteProductImage = (id: string): Promise<ProductDto> =>
  request<ProductDto>(`/products/${id}/image`, {
    method: 'DELETE',
  });

// --- Orders ---
export const fetchOrders = (params: {
  search?: string;
  status?: OrderStatus | '';
  priceStatus?: PriceStatus | '';
  storeId?: string;
  hasPdf?: 'true' | 'false' | '';
  dateField?: 'orderDate' | 'pickupDate' | 'deliveryDate' | 'createdAt';
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedOrdersResponse> => {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.status) qs.set('status', params.status);
  if (params.priceStatus) qs.set('priceStatus', params.priceStatus);
  if (params.storeId) qs.set('storeId', params.storeId);
  if (params.hasPdf) qs.set('hasPdf', params.hasPdf);
  if (params.dateField) qs.set('dateField', params.dateField);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const query = qs.toString();
  return request<PaginatedOrdersResponse>(`/orders${query ? `?${query}` : ''}`);
};

export const fetchOrder = (id: string): Promise<OrderDto> => request<OrderDto>(`/orders/${id}`);

export const createOrder = (input: CreateOrderInput): Promise<OrderDto> =>
  request<OrderDto>('/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const updateOrder = (id: string, input: UpdateOrderInput): Promise<OrderDto> =>
  request<OrderDto>(`/orders/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const updateOrderStatus = (id: string, status: OrderStatus): Promise<OrderDto> =>
  request<OrderDto>(`/orders/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });

export const deleteOrder = (id: string): Promise<{ deleted: true }> =>
  request<{ deleted: true }>(`/orders/${id}`, {
    method: 'DELETE',
  });

export const uploadOrderPdf = (id: string, file: File): Promise<OrderDto> => {
  const form = new FormData();
  form.append('file', file);
  return request<OrderDto>(`/orders/${id}/pdf`, {
    method: 'POST',
    body: form,
  });
};

export const deleteOrderPdf = (id: string): Promise<OrderDto> =>
  request<OrderDto>(`/orders/${id}/pdf`, {
    method: 'DELETE',
  });

export const parseOrderPdf = (file: File): Promise<ParsedWaybillDto> => {
  const form = new FormData();
  form.append('file', file);
  return request<ParsedWaybillDto>('/orders/parse-pdf', {
    method: 'POST',
    body: form,
  });
};

export const rematchUnmatchedOrders = (): Promise<RematchResultDto> =>
  request<RematchResultDto>('/orders/rematch-unmatched', {
    method: 'POST',
  });

export const rematchSingleOrder = (id: string): Promise<RematchResultDto> =>
  request<RematchResultDto>(`/orders/${id}/rematch`, {
    method: 'POST',
  });

export const reparseOrderPdf = (id: string): Promise<OrderDto> =>
  request<OrderDto>(`/orders/${id}/reparse-pdf`, {
    method: 'POST',
  });
