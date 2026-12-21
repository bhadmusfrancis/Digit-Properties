/**
 * API client for Digit Properties. All endpoints validate input server-side;
 * invalid input returns 400 with { error: string }. Validate/sanitize input
 * in the app where possible for better UX. See docs/INPUT_VALIDATION.md.
 */
// Static `process.env.EXPO_PUBLIC_*` so babel-preset-expo inlines it in production.
const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://www.digitproperties.com';

export function getApiUrl(path: string, params?: Record<string, string>): string {
  const base = `${API_URL.replace(/\/$/, '')}/api/${path.replace(/^\//, '')}`;
  if (!params || Object.keys(params).length === 0) return base;
  const search = new URLSearchParams(params).toString();
  return `${base}?${search}`;
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/** AuthContext registers this so a 401 on an authed call can clear the session. */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  unauthorizedHandler = fn;
}

export async function apiFetch(
  path: string,
  options: RequestInit & { token?: string | null; params?: Record<string, string> } = {}
): Promise<Response> {
  const { token, params, ...init } = options;
  const url = getApiUrl(path, params);
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 && token) unauthorizedHandler?.();
  return res;
}

export { API_URL };
