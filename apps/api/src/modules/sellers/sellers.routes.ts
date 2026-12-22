import { Router, type NextFunction, type Request, type Response } from "express";
import { db, Prisma } from "@mnalesh/database";
import {
  adminListQuerySchema,
  createProductSchema,
  fulfillmentUpdateSchema,
  paginationSchema,
  sellerApplicationSchema,
  stockAdjustmentSchema,
  updateProductSchema,
  updateSellerProfileSchema,
} from "@mnalesh/validators";
import { conflict, forbidden, notFound } from "../../common/errors";
import { created, ok, param, parseBody, parseQuery } from "../../common/http";
import { uniqueSlug } from "../../common/slug";
import { authenticate, currentUser } from "../../middleware/auth";
import { imageUpload, MAX_PRODUCT_IMAGES } from "../../middleware/upload";
import * as products from "../catalog/products.service";
import * as orders from "../orders/orders.service";

declare module "express-serve-static-core" {
  interface Request {
    sellerId?: string;
  }
}

export const sellerRouter = Router();
sellerRouter.use(authenticate);

// ─── Application & profile (any signed-in user) ─────────────────────────────

/** Apply to sell. Creates a PENDING profile; an admin approves it, which grants the SELLER role. */
sellerRouter.post("/apply", async (req, res) => {
  const user = currentUser(req);
  const input = parseBody(sellerApplicationSchema, req);
  const existing = await db.sellerProfile.findUnique({ where: { userId: user.id } });
  if (existing && existing.status !== "REJECTED") {
    throw conflict(
      existing.status === "PENDING" ? "Your application is already under review" : `Your shop is ${existing.status.toLowerCase()}`,
      "ALREADY_APPLIED",
    );
  }
  const profile = existing
    ? await db.sellerProfile.update({ where: { id: existing.id }, data: { ...input, status: "PENDING", reviewNote: null } })
    : await db.sellerProfile.create({ data: { ...input, userId: user.id, slug: uniqueSlug(input.shopName) } });
  created(res, profile);
});

sellerRouter.get("/me", async (req, res) => {
  const profile = await db.sellerProfile.findUnique({ where: { userId: currentUser(req).id } });
  ok(res, profile);
});

sellerRouter.patch("/me", async (req, res) => {
  const profile = await db.sellerProfile.findUnique({ where: { userId: currentUser(req).id } });
  if (!profile) throw notFound("Seller profile");
  if (profile.status === "SUSPENDED") throw forbidden("Your shop is suspended");
  ok(res, await db.sellerProfile.update({ where: { id: profile.id }, data: parseBody(updateSellerProfileSchema, req) }));
});

// ─── Everything below requires an approved shop ─────────────────────────────

async function requireApprovedSeller(req: Request, _res: Response, next: NextFunction) {
  const user = currentUser(req);
  const profile = await db.sellerProfile.findUnique({ where: { userId: user.id }, select: { id: true, status: true } });
  if (!profile) throw forbidden("You need a seller account. Apply to sell first.");
  if (profile.status !== "APPROVED") throw forbidden(`Your seller account is ${profile.status.toLowerCase()}`);
  if (user.role !== "SELLER" && user.role !== "ADMIN") throw forbidden();
  req.sellerId = profile.id;
  next();
}
const sellerId = (req: Request) => req.sellerId!;

const approved = Router();
approved.use(requireApprovedSeller);
sellerRouter.use(approved);

approved.get("/dashboard", async (req, res) => {
  const id = sellerId(req);
  const paidItem: Prisma.OrderItemWhereInput = {
    sellerId: id,
    fulfillmentStatus: { not: "CANCELLED" },
    order: { paidAt: { not: null }, status: { not: "REFUNDED" } },
  };
  const since = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);
  const [revenue, toFulfil, productCounts, lowStock, recentItems, daily, top] = await Promise.all([
    db.orderItem.aggregate({ where: paidItem, _sum: { lineTotalCents: true, quantity: true } }),
    db.orderItem.count({ where: { ...paidItem, fulfillmentStatus: { in: ["PENDING", "PROCESSING"] } } }),
    db.product.groupBy({ by: ["status"], where: { sellerId: id, deletedAt: null }, _count: true }),
    db.product.findMany({
      where: { sellerId: id, deletedAt: null, status: "ACTIVE", stock: { lte: 5 } },
      select: { id: true, name: true, stock: true, slug: true },
      orderBy: { stock: "asc" },
      take: 10,
    }),
    db.orderItem.findMany({
      where: paidItem,
      include: { order: { select: { orderNumber: true, paidAt: true, id: true } } },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    db.$queryRaw<{ day: Date; revenue: bigint; orders: bigint }[]>`
      SELECT date_trunc('day', o."paidAt") AS day, SUM(i."lineTotalCents")::bigint AS revenue, COUNT(DISTINCT o.id)::bigint AS orders
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
      WHERE i."sellerId" = ${id} AND i."fulfillmentStatus" <> 'CANCELLED' AND o."paidAt" >= ${since} AND o.status <> 'REFUNDED'
      GROUP BY 1 ORDER BY 1`,
    db.orderItem.groupBy({
      by: ["productId", "productName"],
      where: paidItem,
      _sum: { quantity: true, lineTotalCents: true },
      orderBy: { _sum: { lineTotalCents: "desc" } },
      take: 5,
    }),
  ]);
  const orderCount = await db.order.count({ where: { items: { some: paidItem } } });
  const byDay = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const row = byDay.get(day);
    return { day, revenueCents: Number(row?.revenue ?? 0), orders: Number(row?.orders ?? 0) };
  });
  ok(res, {
    revenueCents: revenue._sum.lineTotalCents ?? 0,
    unitsSold: revenue._sum.quantity ?? 0,
    orderCount,
    itemsToFulfil: toFulfil,
    products: Object.fromEntries(productCounts.map((p) => [p.status, p._count])),
    lowStock,
    recentSales: recentItems,
    salesLast30Days: series,
    topProducts: top.map((t) => ({ productId: t.productId, name: t.productName, units: t._sum.quantity ?? 0, revenueCents: t._sum.lineTotalCents ?? 0 })),
  });
});

// Products
approved.get("/products", async (req, res) => {
  const q = parseQuery(adminListQuerySchema, req);
  const result = await products.listSellerProducts(sellerId(req), q);
  ok(res, result.items, { meta: result.meta });
});

approved.get("/products/:id", async (req, res) => {
  ok(res, await products.getSellerProduct(sellerId(req), param(req, "id")));
});

approved.post("/products", imageUpload.array("images", MAX_PRODUCT_IMAGES), async (req, res) => {
  const input = parseBody(createProductSchema, req);
  created(res, await products.createProduct(sellerId(req), currentUser(req).id, input, (req.files as Express.Multer.File[]) ?? []));
});

approved.patch("/products/:id", imageUpload.array("images", MAX_PRODUCT_IMAGES), async (req, res) => {
  const input = parseBody(updateProductSchema, req);
  ok(res, await products.updateProduct(sellerId(req), currentUser(req).id, param(req, "id"), input, (req.files as Express.Multer.File[]) ?? []));
});

approved.delete("/products/:id", async (req, res) => {
  await products.deleteProduct(sellerId(req), param(req, "id"));
  ok(res, { deleted: true });
});

approved.patch("/products/:id/stock", async (req, res) => {
  ok(res, await products.adjustStock(sellerId(req), currentUser(req).id, param(req, "id"), parseBody(stockAdjustmentSchema, req)));
});

// Orders
approved.get("/orders", async (req, res) => {
  const { page, pageSize } = parseQuery(paginationSchema, req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const result = await orders.listSellerOrders(sellerId(req), page, pageSize, status);
  ok(res, result.items, { meta: result.meta });
});

approved.patch("/order-items/:id", async (req, res) => {
  ok(res, await orders.updateFulfillment(sellerId(req), currentUser(req).id, param(req, "id"), parseBody(fulfillmentUpdateSchema, req)));
});

/** Sales history: every paid line item, newest first. */
approved.get("/sales", async (req, res) => {
  const { page, pageSize } = parseQuery(paginationSchema, req);
  const where: Prisma.OrderItemWhereInput = { sellerId: sellerId(req), order: { paidAt: { not: null } } };
  const [total, items] = await Promise.all([
    db.orderItem.count({ where }),
    db.orderItem.findMany({
      where,
      include: { order: { select: { id: true, orderNumber: true, paidAt: true, status: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  ok(res, items, { meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } });
});
