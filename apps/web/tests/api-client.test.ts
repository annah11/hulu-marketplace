import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, errorMessage, fieldErrors, refreshSession, setAccessToken } from "@/lib/api";
import { safeNext } from "@/lib/forms";
import { translate } from "@/lib/i18n";
import { mockFetch } from "./render";

const session = { user: { id: "u1", name: "Sara", role: "BUYER" }, accessToken: "fresh-token" };

describe("api client", () => {
  beforeEach(() => setAccessToken(null));

  it("unwraps the success envelope and sends the bearer token", async () => {
    const { calls } = mockFetch([{ path: "/users/me", body: { id: "u1" } }]);
    setAccessToken("t1");
    await expect(api("/users/me")).resolves.toEqual({ id: "u1" });
    expect(calls[0]!.headers.Authorization).toBe("Bearer t1");
  });

  it("turns error envelopes into ApiError with field details", async () => {
    mockFetch([{ method: "POST", path: "/auth/register", status: 422, body: { code: "VALIDATION_ERROR", message: "Invalid input", details: [{ path: "email", message: "Enter a valid email address" }] } }]);
    const err = await api<never>("/auth/register", { body: {} }).catch((e: ApiError) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(fieldErrors(err)).toEqual({ email: "Enter a valid email address" });
    expect(errorMessage(err)).toBe("Enter a valid email address");
  });

  it("refreshes once on 401 and retries the request", async () => {
    const { calls } = mockFetch([{ method: "POST", path: "/auth/refresh", body: session }]);
    const base = globalThis.fetch as typeof fetch;
    let orderCalls = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/api/v1/orders")) {
        orderCalls += 1;
        calls.push({ method: "GET", url: String(input), body: undefined, headers: (init?.headers ?? {}) as Record<string, string> });
        return orderCalls === 1
          ? new Response(JSON.stringify({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }), { status: 401 })
          : new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      }
      return base(input, init);
    });
    setAccessToken("stale");
    await expect(api("/orders")).resolves.toEqual([]);
    const refresh = calls.filter((c) => c.url.endsWith("/auth/refresh"));
    expect(refresh).toHaveLength(1);
    expect(refresh[0]!.headers["X-Mnalesh-Client"]).toBe("web");
    expect(orderCalls).toBe(2);
    expect(calls.at(-1)!.headers.Authorization).toBe("Bearer fresh-token");
  });

  it("shares one refresh request between concurrent callers", async () => {
    const { calls } = mockFetch([{ method: "POST", path: "/auth/refresh", body: session }]);
    const [a, b] = await Promise.all([refreshSession(), refreshSession()]);
    expect(a?.accessToken).toBe("fresh-token");
    expect(b).toBe(a);
    expect(calls).toHaveLength(1);
  });

  it("reports network failures with a friendly message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const err = await api<never>("/products").catch((e: ApiError) => e);
    expect(err.code).toBe("NETWORK_ERROR");
  });
});

describe("safeNext (open-redirect guard)", () => {
  it.each([
    ["/orders", "/orders"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    [null, "/"],
  ])("%s → %s", (input, expected) => expect(safeNext(input)).toBe(expected));
});

describe("translate", () => {
  it("uses Amharic when available and falls back to English", () => {
    expect(translate("AM", "nav.cart")).toBe("ጋሪ");
    expect(translate("AM", "status.ARCHIVED")).toBe("Archived");
    expect(translate("EN", "product.onlyLeft", { n: 3 })).toBe("Only 3 left");
  });
});
