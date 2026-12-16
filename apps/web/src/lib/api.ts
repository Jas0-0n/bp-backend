import type {
  CategoryDto,
  CreateCategoryInput,
  CreateProductInput,
  HealthResponse,
  PaginatedProductsResponse,
  ProductDto,
  StoreDto,
  UpdateCategoryInput,
  UpdateProductInput,
} from '@hktvmall-oms/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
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

export const fetchHealth = (): Promise<HealthResponse> => request<HealthResponse>('/health');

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
