import { getLocale, t } from './i18n';
import type { Flight } from '../shared/types';
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  if (import.meta.env.MODE === 'demo') {
    const { demoApi } = await import('./demo/api');
    return demoApi(path, options) as T;
  }
  const response = await fetch(path, {
    ...options,
    headers:
      options?.body instanceof FormData
        ? options.headers
        : { 'Content-Type': 'application/json', ...options?.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
    throw new Error(t(error.error || '请求失败'));
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n);
export const airportName = (a: { nameZh?: string; name?: string; city: string; code: string }) =>
  (getLocale() === 'zh-CN' ? a.nameZh : '') || a.city || a.name || a.code;
export const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames([getLocale()], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
};

export const airlineName = (f: Flight) =>
  f.airlineIdentity?.resolved
    ? `${f.airlineIdentity.code} · ${getLocale() === 'en' ? f.airlineIdentity.name : f.airlineIdentity.nameZh}`
    : f.airline;
