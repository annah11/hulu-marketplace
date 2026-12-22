import { db, Prisma } from "@mnalesh/database";
import type { z } from "zod";
import type { createProductSchema, productQuerySchema, stockAdjustmentSchema, updateProductSchema } from "@mnalesh/validators";
import { getServices } from "../../container";
import { notFound, unprocessable } from "../../common/errors";
import { paginate } from "../../common/http";
import { uniqueSlug } from "../../common/slug";
import { assertImages, MAX_PRODUCT_IMAGES } from "../../middleware/upload";
import {
  PUBLIC_PRODUCT_WHERE,
  productCardInclude,
  reindexProduct,
  searchProductIds,
  toProductCard,
  type ProductCardRow,
} from "../search/search.service";
import { categoryTreeIds } from "./categories.service";

type ProductQuery = z.output<typeof productQuerySchema>;

const SORTS: Record<string, Prisma.ProductOrderByWithRelationInput[]> = {
  newest: [{ createdAt: "desc" }],
  price_asc: [{ priceCents: "asc" }],
  price_desc: [{ priceCents: "desc" }],
  rating: [{ ratingAverage: "desc" }, { ratingCount: "desc" }],
  popular: [{ salesCount: "desc" }, { ratingCount: "desc" }],
};

function sortInMemory(rows: ProductCardRow[], sort: string) {
  const cmp: Record<string, (a: ProductCardRow, b: ProductCardRow) => number> = {
    newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    price_asc: (a, b) => a.priceCents - b.priceCents,
    price_desc: (a, b) => b.priceCents - a.priceCents,
    rating: (a, b) => b.ratingAverage - a.ratingAverage || b.ratingCount - a.ratingCount,
    popular: (a, b) => b.salesCount - a.salesCount,
  };
  return cmp[sort] ? [...rows].sort(cmp[sort]) : rows;
}

/** Public catalogue: browse with filters, or multilingual search when `q` is given. */
export async function listPublicProducts(query: ProductQuery) {
  const filter: Prisma.ProductWhereInput[] = [];
  if (query.category) {
    const ids = await categoryTreeIds(query.category);
    if (!ids) return { items: [], meta: paginate(query.page, query.pageSize, 0) };
    filter.push({ categoryId: { in: ids } });
  }
  if (query.seller) filter.push({ seller: { slug: query.seller } });
  if (query.minPrice !== undefined) filter.push({ priceCents: { gte: Math.round(query.minPrice * 100) } });
  if (query.maxPrice !== undefined) filter.push({ priceCents: { lte: Math.round(query.maxPrice * 100) } });
  if (query.inStock) filter.push({ stock: { gt: 0 } });
  const filterWhere: Prisma.ProductWhereInput = filter.length ? { AND: filter } : {};

  if (query.q) {
    const { ranked } = await searchProductIds(query.q, filterWhere);
    const sorted = query.sort && query.sort !== "relevance" ? sortInMemory(ranked, query.sort) : ranked;
    const start = (query.page - 1) * query.pageSize;
    return {
      items: sorted.slice(start, start + query.pageSize).map(toProductCard),
      meta: paginate(query.page, query.pageSize, sorted.length),
    };
  }

  const where: Prisma.ProductWhereInput = { AND: [PUBLIC_PRODUCT_WHERE, filterWhere] };
  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      include: productCardInclude,
      orderBy: SORTS[query.sort ?? "newest"] ?? SORTS.newest,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { items: rows.map(toProductCard), meta: paginate(query.page, query.pageSize, total) };
}

export async function getPublicProduct(slug: string) {
  const product = await db.product.findFirst({
    where: { slug, ...PUBLIC_PRODUCT_WHERE },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      category: { select: { id: true, slug: true, nameEn: true, nameAm: true } },
      seller: { select: { id: true, shopName: true, slug: true, city: true, description: true, logoUrl: true, createdAt: true } },
      reviews: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, rating: true, comment: true, createdAt: true, user: { select: { name: true } } },
      },
    },
  });
  if (!product) throw notFound("Product");
  const related = await db.product.findMany({
    where: { ...PUBLIC_PRODUCT_WHERE, categoryId: product.categoryId, id: { not: product.id } },
    include: productCardInclude,
    orderBy: [{ salesCount: "desc" }, { createdAt: "desc" }],
    take: 8,
  });
  const { normalizedSearchText: _n, deletedAt: _d, moderationNote: _m, ...publicFields } = product;
  return {
    ...publicFields,
    reviews: product.reviews.map((r) => ({ ...r, user: { name: r.user.name.split(" ")[0] } })),
    related: related.map(toProductCard),
  };
}

// ─── Seller-side management ─────────────────────────────────────────────────

async function assertCategory(categoryId: string) {
  const category = await db.category.findUnique({ where: { id: categoryId } });
  if (!category || !category.isActive) throw unprocessable("Choose a valid category", "INVALID_CATEGORY");
}

async function ownedProduct(sellerId: string, productId: string) {
  const product = await db.product.findFirst({ where: { id: productId, sellerId, deletedAt: null } });
  if (!product) throw notFound("Product");
  return product;
}

async function storeImages(productId: string, files: Express.Multer.File[], startOrder: number, alt: string) {
  const { storage } = getServices();
  const images = assertImages(files);
  const stored = [];
  for (const [i, file] of images.entries()) {
    const obj = await storage.put(file.buffer, file.kind, `products/${productId}`);
    stored.push({ productId, url: obj.url, storageKey: obj.key, alt, sortOrder: startOrder + i });
  }
  if (stored.length) await db.productImage.createMany({ data: stored });
}

export async function createProduct(
  sellerId: string,
  actorId: string,
  input: z.output<typeof createProductSchema>,
  files: Express.Multer.File[],
) {
  await assertCategory(input.categoryId);
  if (files.length > MAX_PRODUCT_IMAGES) throw unprocessable(`At most ${MAX_PRODUCT_IMAGES} images per product`);
  assertImages(files); // validate before writing anything

  const product = await db.$transaction(async (tx) => {
    const p = await tx.product.create({
      data: {
        sellerId,
        categoryId: input.categoryId,
        slug: uniqueSlug(input.name),
        name: input.name,
        nameAm: input.nameAm,
        description: input.description,
        descriptionAm: input.descriptionAm,
        priceCents: input.price,
        compareAtPriceCents: input.compareAtPrice || null,
        stock: input.stock,
        sku: input.sku,
        status: input.status,
        keywords: input.keywords,
        searchAliases: input.searchAliases,
      },
    });
    if (input.stock > 0) {
      await tx.stockMovement.create({
        data: { productId: p.id, delta: input.stock, quantityAfter: input.stock, reason: "INITIAL", actorId },
      });
    }
    return p;
  });
  try {
    await storeImages(product.id, files, 0, input.name);
  } catch (err) {
    // Nothing references a brand-new product yet, so remove it rather than leave it half-created.
    await db.product.delete({ where: { id: product.id } }).catch(() => undefined);
    throw err;
  }
  await reindexProduct(product.id);
  return getSellerProduct(sellerId, product.id);
}

export async function updateProduct(
  sellerId: string,
  actorId: string,
  productId: string,
  input: z.output<typeof updateProductSchema>,
  files: Express.Multer.File[],
) {
  const product = await ownedProduct(sellerId, productId);
  if (input.categoryId) await assertCategory(input.categoryId);
  assertImages(files);

  const existingImages = await db.productImage.findMany({ where: { productId }, orderBy: { sortOrder: "asc" } });
  const keepIds = input.keepImageIds ?? existingImages.map((i) => i.id);
  const kept = keepIds.map((id) => existingImages.find((i) => i.id === id)).filter((i) => i !== undefined);
  const removed = existingImages.filter((i) => !keepIds.includes(i.id));
  if (kept.length + files.length > MAX_PRODUCT_IMAGES) throw unprocessable(`At most ${MAX_PRODUCT_IMAGES} images per product`);

  const price = input.price ?? product.priceCents;
  const compareAt = input.compareAtPrice === undefined ? product.compareAtPriceCents : input.compareAtPrice || null;
  if (compareAt !== null && compareAt <= price) {
    throw unprocessable("Compare-at price must be higher than the price", "INVALID_COMPARE_AT_PRICE");
  }

  await db.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: productId },
      data: {
        name: input.name,
        nameAm: input.nameAm,
        description: input.description,
        descriptionAm: input.descriptionAm,
        categoryId: input.categoryId,
        priceCents: input.price,
        compareAtPriceCents: compareAt,
        sku: input.sku,
        status: input.status,
        keywords: input.keywords,
        searchAliases: input.searchAliases,
      },
    });
    if (input.stock !== undefined && input.stock !== product.stock) {
      await tx.product.update({ where: { id: productId }, data: { stock: input.stock } });
      await tx.stockMovement.create({
        data: { productId, delta: input.stock - product.stock, quantityAfter: input.stock, reason: "MANUAL_ADJUSTMENT", actorId },
      });
    }
    await tx.productImage.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } });
    for (const [order, image] of kept.entries()) {
      await tx.productImage.update({ where: { id: image.id }, data: { sortOrder: order } });
    }
  });
  const { storage } = getServices();
  await Promise.all(removed.map((r) => storage.remove(r.storageKey)));
  await storeImages(productId, files, kept.length, input.name ?? product.name);
  await reindexProduct(productId);
  return getSellerProduct(sellerId, productId);
}

/** Soft delete: order history keeps referencing the product. */
export async function deleteProduct(sellerId: string, productId: string) {
  await ownedProduct(sellerId, productId);
  await db.$transaction([
    db.product.update({ where: { id: productId }, data: { deletedAt: new Date(), status: "ARCHIVED" } }),
    db.cartItem.deleteMany({ where: { productId } }),
  ]);
}

export async function adjustStock(
  sellerId: string,
  actorId: string,
  productId: string,
  input: z.output<typeof stockAdjustmentSchema>,
) {
  await ownedProduct(sellerId, productId);
  return db.$transaction(async (tx) => {
    // Lock the row so concurrent checkouts and adjustments serialise.
    const [row] = await tx.$queryRaw<{ stock: number }[]>`SELECT stock FROM "Product" WHERE id = ${productId} FOR UPDATE`;
    const current = row?.stock ?? 0;
    const next = input.quantity ?? current + (input.delta ?? 0);
    if (next < 0) throw unprocessable("Stock cannot go below zero", "NEGATIVE_STOCK");
    const updated = await tx.product.update({ where: { id: productId }, data: { stock: next } });
    await tx.stockMovement.create({
      data: { productId, delta: next - current, quantityAfter: next, reason: "MANUAL_ADJUSTMENT", actorId, note: input.note },
    });
    return { id: updated.id, stock: updated.stock };
  });
}

export async function listSellerProducts(sellerId: string, opts: { page: number; pageSize: number; q?: string; status?: string }) {
  const where: Prisma.ProductWhereInput = {
    sellerId,
    deletedAt: null,
    ...(opts.status && ["DRAFT", "ACTIVE", "ARCHIVED"].includes(opts.status) ? { status: opts.status as "ACTIVE" } : {}),
    ...(opts.q
      ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { nameAm: { contains: opts.q } }, { sku: { contains: opts.q, mode: "insensitive" } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      include: { images: { orderBy: { sortOrder: "asc" }, take: 1 }, category: { select: { nameEn: true, nameAm: true } } },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    items: rows.map(({ normalizedSearchText: _n, images, ...p }) => ({ ...p, imageUrl: images[0]?.url ?? null })),
    meta: paginate(opts.page, opts.pageSize, total),
  };
}

export async function getSellerProduct(sellerId: string, productId: string) {
  const product = await db.product.findFirst({
    where: { id: productId, sellerId, deletedAt: null },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      category: { select: { id: true, slug: true, nameEn: true, nameAm: true } },
      stockMovements: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!product) throw notFound("Product");
  const { normalizedSearchText: _n, ...rest } = product;
  return rest;
}
