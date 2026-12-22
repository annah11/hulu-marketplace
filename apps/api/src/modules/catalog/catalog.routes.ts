import { Router } from "express";
import { db } from "@mnalesh/database";
import { paginationSchema, productQuerySchema, suggestQuerySchema } from "@mnalesh/validators";
import { notFound } from "../../common/errors";
import { ok, param, parseQuery } from "../../common/http";
import { searchLimiter } from "../../middleware/rate-limit";
import { suggest } from "../search/search.service";
import { listCategories } from "./categories.service";
import { getPublicProduct, listPublicProducts } from "./products.service";

export const catalogRouter = Router();

catalogRouter.get("/categories", async (_req, res) => {
  ok(res, await listCategories());
});

catalogRouter.get("/products", searchLimiter, async (req, res) => {
  const result = await listPublicProducts(parseQuery(productQuerySchema, req));
  ok(res, result.items, { meta: result.meta });
});

catalogRouter.get("/products/:slug", async (req, res) => {
  ok(res, await getPublicProduct(param(req, "slug")));
});

catalogRouter.get("/search/suggest", searchLimiter, async (req, res) => {
  const { q, limit } = parseQuery(suggestQuerySchema, req);
  ok(res, await suggest(q, limit));
});

/** Public storefront of an approved seller. */
catalogRouter.get("/sellers/:slug", async (req, res) => {
  const seller = await db.sellerProfile.findFirst({
    where: { slug: param(req, "slug"), status: "APPROVED" },
    select: { id: true, shopName: true, slug: true, description: true, city: true, logoUrl: true, approvedAt: true, createdAt: true },
  });
  if (!seller) throw notFound("Shop");
  const { page, pageSize } = parseQuery(paginationSchema, req);
  const [products, reviews] = await Promise.all([
    listPublicProducts({ page, pageSize, seller: seller.slug, sort: "newest", inStock: false }),
    // Shop rating = mean of all review scores across the shop's products (not a mean of product means).
    db.review.aggregate({ where: { product: { sellerId: seller.id } }, _count: true, _avg: { rating: true } }),
  ]);
  ok(res, {
    ...seller,
    productCount: products.meta.total,
    ratingAverage: Number((reviews._avg.rating ?? 0).toFixed(2)),
    ratingCount: reviews._count,
    products: products.items,
    productsMeta: products.meta,
  });
});
