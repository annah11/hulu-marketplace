import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { AuthProvider } from "@/lib/auth";
import { CartProvider } from "@/lib/cart";
import { I18nProvider } from "@/lib/i18n";

/** Render inside the real providers (query client without retries). */
export function renderWithProviders(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <AuthProvider>
          <CartProvider>{ui}</CartProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

type Route = { method?: string; path: string | RegExp; status?: number; body: unknown };

/** Minimal fetch mock: matches method + path, returns the Mnalesh envelope. Records calls. */
export function mockFetch(routes: Route[]) {
  const calls: { method: string; url: string; body: unknown; headers: Record<string, string> }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push({ method, url: url.toString(), body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body, headers: (init?.headers ?? {}) as Record<string, string> });
    const route = routes.find((r) => (r.method ?? "GET") === method && (typeof r.path === "string" ? url.pathname === `/api/v1${r.path}` : r.path.test(url.pathname)));
    if (!route) return new Response(JSON.stringify({ success: false, error: { code: "NOT_FOUND", message: `No mock for ${method} ${url.pathname}` } }), { status: 404 });
    const status = route.status ?? 200;
    const body = status < 400 ? { success: true, data: route.body } : { success: false, error: route.body };
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}
