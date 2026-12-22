import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useCart } from "@/lib/cart";
import type { ProductCard } from "@/lib/types";
import { mockFetch, renderWithProviders } from "./render";

const product: ProductCard = {
  id: "p1", slug: "leather-sandals", name: "Leather Sandals", nameAm: null, priceCents: 185000, compareAtPriceCents: null, currency: "ETB",
  stock: 2, imageUrl: null, ratingAverage: 0, ratingCount: 0, salesCount: 0, category: { slug: "shoes", nameEn: "Shoes", nameAm: "ጫማዎች" },
  seller: { shopName: "Alem Fashion", slug: "alem-fashion", city: "Addis Ababa" }, createdAt: "2026-12-01T00:00:00Z",
};

function CartProbe() {
  const { cart, add, isGuest } = useCart();
  return (
    <div>
      <span>guest:{String(isGuest)}</span>
      <span>count:{cart?.itemCount ?? 0}</span>
      <span>total:{cart?.totalCents ?? 0}</span>
      <button onClick={() => add(product)}>add</button>
    </div>
  );
}

describe("guest cart", () => {
  it("keeps items locally, applies the delivery fee and respects stock", async () => {
    mockFetch([
      { method: "POST", path: "/auth/refresh", status: 401, body: { code: "UNAUTHORIZED", message: "No session" } },
      { path: "/settings/public", body: { deliveryFeeCents: 15000, freeDeliveryThresholdCents: 500000 } },
    ]);
    renderWithProviders(<CartProbe />);
    await waitFor(() => expect(screen.getByText("guest:true")).toBeInTheDocument());
    await userEvent.click(screen.getByText("add"));
    await userEvent.click(screen.getByText("add"));
    await userEvent.click(screen.getByText("add")); // exceeds stock of 2 → rejected
    await waitFor(() => expect(screen.getByText("count:2")).toBeInTheDocument());
    expect(screen.getByText(`total:${185000 * 2 + 15000}`)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem("mnalesh_guest_cart")!)).toHaveLength(1);
  });
});
