import { describe, expect, it } from "vitest";
import { categoriesMessage, searchMessage, welcomeMessage } from "../src/catalog";

const config = { apiUrl: "http://api.test", webUrl: "https://mnalesh.test" };
const respond = (data: unknown, meta?: unknown) =>
  (async () => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 })) as unknown as typeof fetch;

describe("bot messages", () => {
  it("lists search results with links, prices and an 'all results' link", async () => {
    let requested = "";
    const fetchImpl = (async (url: string) => {
      requested = url;
      return new Response(JSON.stringify({
        success: true,
        data: [{ slug: "leather-sandals", name: "Leather Sandals", nameAm: "የቆዳ ጫማ", priceCents: 185000, stock: 3, seller: { shopName: "Alem <Fashion>" } }],
        meta: { total: 7 },
      }));
    }) as unknown as typeof fetch;
    const text = await searchMessage(config, "chama", fetchImpl);
    expect(requested).toBe("http://api.test/api/v1/products?q=chama&pageSize=5");
    expect(text).toContain('<a href="https://mnalesh.test/products/leather-sandals">Leather Sandals · የቆዳ ጫማ</a>');
    expect(text).toContain("1,850.00 ETB · Alem &lt;Fashion&gt;");
    expect(text).toContain("See all 7 results");
  });

  it("explains how to search when the query is empty, without calling the API", async () => {
    const text = await searchMessage(config, "   ", (() => { throw new Error("should not fetch"); }) as unknown as typeof fetch);
    expect(text).toContain("/search chama");
  });

  it("handles no results and escapes the query", async () => {
    const text = await searchMessage(config, "<b>x</b>", respond([]));
    expect(text).toContain("No products found for “&lt;b&gt;x&lt;/b&gt;”");
  });

  it("lists top-level categories only", async () => {
    const text = await categoriesMessage(config, respond([
      { slug: "fashion", nameEn: "Fashion", nameAm: "ፋሽን", productCount: 4, parentId: null },
      { slug: "traditional-clothing", nameEn: "Traditional", nameAm: "ባህላዊ", productCount: 2, parentId: "x" },
    ]));
    expect(text).toContain("Fashion · ፋሽን</a> (4)");
    expect(text).not.toContain("Traditional");
  });

  it("welcomes users with the Mnalesh brand, never the old name", () => {
    const text = welcomeMessage(config);
    expect(text).toContain("Mnalesh");
    expect(text).not.toMatch(/hulu/i);
  });
});
