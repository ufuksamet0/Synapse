import { apiFetch } from "../app/_product/client";
export const API_BASE = process.env.NEXT_PUBLIC_API || "/backend";
export async function api<T>(path: string, key?: string, init?: RequestInit): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await apiFetch(`${API_BASE}${path}`, { ...init, cache: "no-store", headers: { ...(key ? { "X-API-Key": key } : {}), ...(init?.headers || {}) } });
    if (!res.ok) {
      let detail = res.statusText;
      try { detail = (await res.json()).detail || detail; } catch {}
      return { data: null, error: `${res.status}: ${detail}` };
    }
    return { data: await res.json() as T, error: null };
  } catch (e) { return { data: null, error: `API unreachable (${API_BASE}): ${String(e)}` }; }
}
