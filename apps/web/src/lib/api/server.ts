import 'server-only';
import { cookies } from 'next/headers';
import type { SearchHit } from '@skytech/contracts';
import { redirect } from 'next/navigation';

const SESSION_COOKIE = 'skytech_session';

function baseUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
}

export class ServerApiError extends Error {
  constructor(readonly status: number) {
    super(`API responded ${String(status)}`);
  }
}

async function request(path: string, auth: boolean): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth) {
    const session = (await cookies()).get(SESSION_COOKIE);
    if (session) headers.Cookie = `${SESSION_COOKIE}=${session.value}`;
  }
  // Public pages are rendered per request in this phase (no stale cache after publishing).
  return fetch(`${baseUrl()}/api${path}`, { headers, cache: 'no-store' });
}

/** Public API: returns null on 404 (the page shows notFound()). */
export async function publicApi<T>(path: string): Promise<T | null> {
  const res = await request(path, false);
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerApiError(res.status);
  return (await res.json()) as T;
}

/** Staff API from server components: forwards the session; 401 → login page. */
export async function adminApi<T>(path: string): Promise<T> {
  const res = await request(path, true);
  if (res.status === 401)
    redirect(path.startsWith('/admin/library/') ? '/admin/login?next=/learning' : '/admin/login');
  if (res.status === 403 && path.startsWith('/admin/library/')) redirect('/learning-access');
  if (!res.ok) throw new ServerApiError(res.status);
  return (await res.json()) as T;
}

export async function adminApiOrNull<T>(path: string): Promise<T | null> {
  const res = await request(path, true);
  if (res.status === 401)
    redirect(path.startsWith('/admin/library/') ? '/admin/login?next=/learning' : '/admin/login');
  if (res.status === 403 && path.startsWith('/admin/library/')) redirect('/learning-access');
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerApiError(res.status);
  return (await res.json()) as T;
}

/** Public base URL of stored media (runtime value, so one build fits every environment). */
export function mediaBaseUrl(): string {
  return process.env.NEXT_PUBLIC_MEDIA_URL ?? 'http://localhost:9000/skytech-media';
}

export async function searchApi(q: string, section: string, kind: string): Promise<SearchHit[]> {
  const suffix = '?' + new URLSearchParams({ q, section, kind }).toString();
  if ((await cookies()).has(SESSION_COOKIE)) {
    const response = await request('/admin/library/search' + suffix, true);
    if (response.ok) return (await response.json()) as SearchHit[];
    if (![401, 403].includes(response.status)) throw new ServerApiError(response.status);
  }
  return (await publicApi<SearchHit[]>('/v1/search' + suffix)) ?? [];
}

export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
}
