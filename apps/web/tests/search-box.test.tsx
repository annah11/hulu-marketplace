import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { SearchBox } from "@/components/search-box";
import { searchHistory } from "@/lib/use-debounce";
import { mockFetch, renderWithProviders } from "./render";
import { routerMock } from "./setup";

const base = [
  { method: "POST", path: "/auth/refresh", status: 401, body: { code: "UNAUTHORIZED", message: "No session" } },
  { path: "/settings/public", body: { deliveryFeeCents: 0, freeDeliveryThresholdCents: 0 } },
  {
    path: "/search/suggest",
    body: {
      products: [{ slug: "leather-sandals", name: "Leather Sandals", nameAm: "የቆዳ ጫማ", priceCents: 185000, imageUrl: null }],
      categories: [{ slug: "shoes", nameEn: "Shoes", nameAm: "ጫማዎች" }],
    },
  },
];

describe("SearchBox", () => {
  it("debounces suggestions: one request after typing stops", async () => {
    const { calls } = mockFetch(base);
    renderWithProviders(<SearchBox />);
    await userEvent.type(screen.getByRole("combobox"), "chama");
    expect(await screen.findByRole("option", { name: /Leather Sandals/ })).toBeInTheDocument();
    const suggestCalls = calls.filter((c) => c.url.includes("/search/suggest"));
    expect(suggestCalls).toHaveLength(1);
    expect(new URL(suggestCalls[0]!.url).searchParams.get("q")).toBe("chama");
    expect(screen.getByRole("option", { name: /Shoes/ })).toBeInTheDocument();
  });

  it("supports keyboard selection of a suggestion", async () => {
    mockFetch(base);
    renderWithProviders(<SearchBox />);
    const box = screen.getByRole("combobox");
    await userEvent.type(box, "chama");
    await screen.findByRole("option", { name: /Leather Sandals/ });
    // Options: [search "chama", category Shoes, product Leather Sandals]
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(box).toHaveAttribute("aria-activedescendant");
    await userEvent.keyboard("{Enter}");
    expect(routerMock.push).toHaveBeenCalledWith("/products/leather-sandals");
  });

  it("submits a free-text query and records it in history", async () => {
    mockFetch(base);
    renderWithProviders(<SearchBox />);
    await userEvent.type(screen.getByRole("combobox"), "ቡና{Enter}");
    expect(routerMock.push).toHaveBeenCalledWith(`/products?q=${encodeURIComponent("ቡና")}`);
    expect(searchHistory.read()).toEqual(["ቡና"]);
  });

  it("shows recent searches on focus and can clear them", async () => {
    mockFetch(base);
    searchHistory.add("kemis");
    renderWithProviders(<SearchBox />);
    await act(async () => screen.getByRole("combobox").focus());
    expect(await screen.findByRole("option", { name: "kemis" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(searchHistory.read()).toEqual([]));
  });

  it("does not query for a single character", async () => {
    const { calls } = mockFetch(base);
    renderWithProviders(<SearchBox />);
    await userEvent.type(screen.getByRole("combobox"), "c");
    await new Promise((r) => setTimeout(r, 400));
    expect(calls.some((c) => c.url.includes("/search/suggest"))).toBe(false);
  });
});
