const TOKEN_KEY = 'hktvmall_oms_auth_token';

export const getAuthToken = (): string | null => {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setAuthToken = (token: string): void => {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // ignore storage quota errors
  }
};

export const clearAuthToken = (): void => {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
};

/**
 * Resolves backend-relative file paths (`/api/files/...`) against `VITE_API_BASE_URL`
 * so cross-origin production deployments (Vercel -> Cloud Run / Render) load images & PDFs cleanly.
 */
export const resolveFileUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;

  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '/api').trim();
  if (/^https?:\/\//i.test(apiBase)) {
    try {
      const origin = new URL(apiBase).origin;
      return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
    } catch {
      return url;
    }
  }
  return url;
};

export const appendQueryParams = (
  url: string,
  params: Record<string, string>,
): string => {
  const qs = new URLSearchParams(params).toString();
  if (!qs) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${qs}`;
};
