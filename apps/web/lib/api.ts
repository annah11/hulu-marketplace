/**
 * Thin fetch client for the Mnalesh API.
 *
 * - The access token lives only in memory (never localStorage), so injected scripts cannot
 *   steal a long-lived credential.
 * - The refresh token is an httpOnly cookie scoped to `/api/v1/auth`. Requests that use it send
 *   `X-Mnalesh-Client: web`, which forces a CORS preflight and so blocks cross-site forgery.
 * - A 401 triggers one single-flight refresh and a retry.
 */
import type { PaginationMeta, Session } from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");
const BASE = `${API_URL}/api/v1`;
const CLIENT_HEADER = { "X-Mnalesh-Client": "web" };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: { path: string; message: string }[],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let accessToken: string | null = null;
let refreshing: Promise<Session | null> | null = null;
const sessionListeners = new Set<(session: Session | null) => void>();

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** The auth provider subscribes so a refresh done by any request updates the signed-in user. */
export function onSessionChange(listener: (session: Session | null) => void) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

type Query = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Query;
  /** Send the access token (default true). */
  auth?: boolean;
  signal?: AbortSignal;
}

export function buildUrl(path: string, query?: Query) {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}

async function parse<T>(res: Response): Promise<{ data: T; meta?: PaginationMeta }> {
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // Non-JSON body (proxy error page, empty 204, …).
  }
  const body = json as { success?: boolean; data?: T; meta?: PaginationMeta; error?: { code: string; message: string; details?: { path: string; message: string }[]; requestId?: string } } | null;
  if (!res.ok || !body?.success) {
    const err = body?.error;
    throw new ApiError(
      err?.message ?? (res.status >= 500 ? "The server had a problem. Please try again." : `Request failed (${res.status})`),
      res.status,
      err?.code ?? "HTTP_ERROR",
      err?.details,
      err?.requestId,
    );
  }
  return { data: body.data as T, meta: body.meta };
}

async function send(path: string, opts: RequestOptions) {
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  if (opts.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      credentials: "include",
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("Cannot reach Mnalesh right now. Check your connection and try again.", 0, "NETWORK_ERROR");
  }
}

/** Exchange the refresh cookie for a new session. Concurrent callers share one request. */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: "POST",
        headers: { ...CLIENT_HEADER, "Content-Type": "application/json" },
        body: "{}",
        credentials: "include",
      });
      if (!res.ok) {
        setAccessToken(null);
        sessionListeners.forEach((l) => l(null));
        return null;
      }
      const { data } = await parse<Session>(res);
      setAccessToken(data.accessToken);
      sessionListeners.forEach((l) => l(data));
      return data;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<{ data: T; meta?: PaginationMeta }> {
  let res = await send(path, opts);
  if (res.status === 401 && opts.auth !== false && accessToken) {
    const session = await refreshSession();
    if (session) res = await send(path, opts);
  }
  return parse<T>(res);
}

/** Convenience wrapper returning only `data`. */
export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await request<T>(path, opts)).data;
}

/** Auth calls that set or clear the refresh cookie. */
export const authApi = {
  async login(email: string, password: string) {
    const res = await fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { ...CLIENT_HEADER, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      credentials: "include",
    }).catch(() => {
      throw new ApiError("Cannot reach Mnalesh right now.", 0, "NETWORK_ERROR");
    });
    return (await parse<Session>(res)).data;
  },
  async register(input: Record<string, unknown>) {
    const res = await fetch(`${BASE}/auth/register`, {
      method: "POST",
      headers: { ...CLIENT_HEADER, "Content-Type": "application/json" },
      body: JSON.stringify(input),
      credentials: "include",
    }).catch(() => {
      throw new ApiError("Cannot reach Mnalesh right now.", 0, "NETWORK_ERROR");
    });
    return (await parse<Session>(res)).data;
  },
  async changePassword(currentPassword: string, newPassword: string) {
    const res = await fetch(`${BASE}/auth/change-password`, {
      method: "POST",
      headers: { ...CLIENT_HEADER, "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify({ currentPassword, newPassword }),
      credentials: "include",
    });
    return (await parse<Session>(res)).data;
  },
  async logout() {
    await fetch(`${BASE}/auth/logout`, {
      method: "POST",
      headers: { ...CLIENT_HEADER, "Content-Type": "application/json" },
      body: "{}",
      credentials: "include",
    }).catch(() => undefined);
    setAccessToken(null);
  },
};

/** Server-side fetch for public data (Server Components). Returns null on any failure. */
export async function serverGet<T>(path: string, query?: Query, revalidate = 60): Promise<{ data: T; meta?: PaginationMeta } | null> {
  try {
    const res = await fetch(buildUrl(path, query), { next: { revalidate } });
    if (!res.ok) return null;
    return await parse<T>(res);
  } catch {
    return null;
  }
}

/** First validation message for a form field, from an ApiError. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.details) return {};
  const out: Record<string, string> = {};
  for (const d of err.details) if (d.path && !out[d.path]) out[d.path] = d.message;
  return out;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.details?.[0]?.message ?? err.message;
  return "Something went wrong. Please try again.";
}
