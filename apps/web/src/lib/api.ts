import type { HealthResponse } from '@hktvmall-oms/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json() as Promise<HealthResponse>;
}
