import { describe, expect, it } from "vitest";
import {
  FULFILLMENT_STATUSES,
  FULFILLMENT_TRANSITIONS,
  checkoutSchema,
  emailSchema,
  etbToCentsSchema,
  formatMoney,
  optionalPhoneSchema,
  paginationSchema,
  passwordSchema,
  phoneSchema,
  productQuerySchema,
  registerSchema,
  reviewSchema,
  stockAdjustmentSchema,
} from "../src";

describe("money", () => {
  it("formats santim as ETB in English and ብር in Amharic", () => {
    expect(formatMoney(125_000)).toBe("1,250.00 ETB");
    expect(formatMoney(125_050, { lang: "AM" })).toBe("ብር 1,250.50");
    expect(formatMoney(99, { showCurrency: false })).toBe("0.99");
  });

  it("converts birr input to integer santim without float drift", () => {
    expect(etbToCentsSchema.parse("19.99")).toBe(1999);
    expect(etbToCentsSchema.parse(0.1 + 0.2)).toBe(30);
    expect(etbToCentsSchema.safeParse(-1).success).toBe(false);
  });
});

describe("identity fields", () => {
  it("accepts Ethiopian mobile numbers in local and international form", () => {
    expect(phoneSchema.parse("0911 234-567")).toBe("0911234567");
    expect(phoneSchema.parse("+251711234567")).toBe("+251711234567");
    expect(phoneSchema.safeParse("0811234567").success).toBe(false);
    expect(phoneSchema.safeParse("091123456").success).toBe(false);
    expect(optionalPhoneSchema.parse("")).toBeUndefined();
  });

  it("normalises email and requires letters and digits in passwords", () => {
    expect(emailSchema.parse("  Sara@Example.COM ")).toBe("sara@example.com");
    expect(passwordSchema.safeParse("password").success).toBe(false);
    expect(passwordSchema.safeParse("12345678").success).toBe(false);
    expect(passwordSchema.safeParse("Mnalesh2026").success).toBe(true);
  });

  it("defaults the preferred language on registration", () => {
    const parsed = registerSchema.parse({ name: "Sara", email: "sara@example.com", password: "Abcdef12" });
    expect(parsed.preferredLanguage).toBe("EN");
    expect(parsed.phone).toBeUndefined();
  });
});

describe("queries", () => {
  it("caps page size and coerces query strings", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(paginationSchema.safeParse({ pageSize: "500" }).success).toBe(false);
    const q = productQuerySchema.parse({ q: " ጫማ ", inStock: "true", minPrice: "100", sort: "price_asc" });
    expect(q).toMatchObject({ q: "ጫማ", inStock: true, minPrice: 100, sort: "price_asc" });
    expect(productQuerySchema.safeParse({ sort: "cheapest" }).success).toBe(false);
  });
});

describe("orders", () => {
  const shipping = { fullName: "Sara Mohammed", phone: "0944556677", city: "Addis Ababa", line1: "Bole, House 12" };

  it("requires exactly one of a saved address or a delivery address at checkout", () => {
    expect(checkoutSchema.safeParse({ addressId: "addr_1" }).success).toBe(true);
    expect(checkoutSchema.safeParse({ shipping }).success).toBe(true);
    expect(checkoutSchema.safeParse({}).success).toBe(false);
    expect(checkoutSchema.safeParse({ addressId: "addr_1", shipping }).success).toBe(false);
  });

  it("only allows forward fulfilment transitions, with terminal states", () => {
    for (const status of FULFILLMENT_STATUSES) {
      expect(FULFILLMENT_TRANSITIONS[status]).not.toContain(status);
    }
    expect(FULFILLMENT_TRANSITIONS.DELIVERED).toEqual([]);
    expect(FULFILLMENT_TRANSITIONS.CANCELLED).toEqual([]);
    expect(FULFILLMENT_TRANSITIONS.SHIPPED).not.toContain("CANCELLED");
  });

  it("validates review ratings and stock adjustments", () => {
    expect(reviewSchema.safeParse({ orderItemId: "i1", rating: 6 }).success).toBe(false);
    expect(reviewSchema.parse({ orderItemId: "i1", rating: "4" }).rating).toBe(4);
    expect(stockAdjustmentSchema.safeParse({ delta: -2 }).success).toBe(true);
    expect(stockAdjustmentSchema.safeParse({ quantity: 5 }).success).toBe(true);
    expect(stockAdjustmentSchema.safeParse({ quantity: 5, delta: 1 }).success).toBe(false);
    expect(stockAdjustmentSchema.safeParse({}).success).toBe(false);
  });
});
