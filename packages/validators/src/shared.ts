/** Shared constants and helpers used by both the API and the web app. */

export const BRAND = {
  name: "Mnalesh",
  nameAm: "ምናለሽ",
  tagline: "Everything you need, from sellers you trust.",
  taglineAm: "የሚፈልጉትን ሁሉ፣ ከሚያምኗቸው ሻጮች።",
  currency: "ETB",
} as const;

export const USER_ROLES = ["BUYER", "SELLER", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FULFILLMENT_STATUSES = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export const PAYMENT_STATUSES = ["PENDING", "SUCCESS", "FAILED", "CANCELLED", "REFUNDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Allowed seller-driven transitions for an order item. Anything not listed is rejected by the API.
 * PENDING is only reachable before payment; sellers can act only once the order is PAID.
 */
export const FULFILLMENT_TRANSITIONS: Record<FulfillmentStatus, readonly FulfillmentStatus[]> = {
  PENDING: ["PROCESSING", "SHIPPED", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/** Integer santim → "1,250.00 ETB" (or "ብር 1,250.00" in Amharic). */
export function formatMoney(cents: number, opts: { lang?: "EN" | "AM"; showCurrency?: boolean } = {}): string {
  const { lang = "EN", showCurrency = true } = opts;
  const value = (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!showCurrency) return value;
  return lang === "AM" ? `ብር ${value}` : `${value} ETB`;
}

export function centsToEtb(cents: number): number {
  return Math.round(cents) / 100;
}

/** Envelope returned by every Mnalesh API endpoint. */
export type ApiSuccess<T> = { success: true; data: T; meta?: PaginationMeta };
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; details?: unknown; requestId?: string };
};
export type ApiEnvelope<T> = ApiSuccess<T> | ApiFailure;

export type PaginationMeta = { page: number; pageSize: number; total: number; totalPages: number };
