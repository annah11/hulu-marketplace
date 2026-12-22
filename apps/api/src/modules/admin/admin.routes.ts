import { Router } from "express";
import { db, Prisma } from "@mnalesh/database";
import {
  adminListQuerySchema,
  adminUpdateUserSchema,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  categorySchema,
  moderateProductSchema,
  platformSettingsSchema,
  refundSchema,
  sellerDecisionSchema,
  synonymSchema,
  updateCategorySchema,
} from "@mnalesh/validators";
import { z } from "zod";
import { conflict, forbidden, notFound, unprocessable } from "../../common/errors";
import { created, ok, paginate, param, parseBody, parseQuery } from "../../common/http";
import { authenticate, currentUser, requireRole } from "../../middleware/auth";
import { createCategory, deleteCategory, listCategories, updateCategory } from "../catalog/categories.service";
import { getSettings, updateSettings } from "../platform/settings.service";
import { refundPayment } from "../payments/payments.service";
import { invalidateDictionary, reindexAll } from "../search/search.service";
import { toPublicUser } from "../users/users.mapper";

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole("ADMIN"));

const audit = (actorId: string, action: string, entityType: string, entityId: string | null, metadata?: Record<string, unknown>) =>
  db.auditLog.create({ data: { actorId, action, entityType, entityId, metadata: (metadata ?? {}) as Prisma.InputJsonValue } });

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

// ─── Overview & reports ─────────────────────────────────────────────────────

adminRouter.get("/stats", async (_req, res) => {
  const paid = { paidAt: { not: null } } satisfies Prisma.OrderWhereInput;
  const [users, sellersByStatus, products, ordersByStatus, gmv, refunds, attention, recentOrders] = await Promise.all([
    db.user.groupBy({ by: ["role"], _count: true }),
    db.sellerProfile.groupBy({ by: ["status"], _count: true }),
    db.product.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    db.order.groupBy({ by: ["status"], _count: true }),
    db.order.aggregate({ where: { ...paid, status: { not: "REFUNDED" } }, _sum: { totalCents: true }, _count: true }),
    db.payment.aggregate({ _sum: { refundedCents: true } }),
    db.payment.count({ where: { requiresRefund: true } }),
    db.order.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { buyer: { select: { name: true } } } }),
  ]);
  ok(res, {
    users: Object.fromEntries(users.map((u) => [u.role, u._count])),
    sellers: Object.fromEntries(sellersByStatus.map((s) => [s.status, s._count])),
    activeProducts: products,
    orders: Object.fromEntries(ordersByStatus.map((o) => [o.status, o._count])),
    grossMerchandiseValueCents: gmv._sum.totalCents ?? 0,
    paidOrders: gmv._count,
    refundedCents: refunds._sum.refundedCents ?? 0,
    paymentsRequiringRefund: attention,
    recentOrders,
  });
});

/** Sales report for a date range (defaults to the last 30 days). */
adminRouter.get("/reports/sales", async (req, res) => {
  const { from, to } = parseQuery(
    z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }),
    req,
  );
  const end = to ?? new Date();
  const start = from ?? new Date(end.getTime() - 30 * 86_400_000);
  const [byDay, byCategory, bySeller] = await Promise.all([
    db.$queryRaw<{ day: Date; orders: bigint; revenue: bigint }[]>`
      SELECT date_trunc('day', "paidAt") AS day, COUNT(*)::bigint AS orders, SUM("totalCents")::bigint AS revenue
      FROM "Order" WHERE "paidAt" BETWEEN ${start} AND ${end} AND status <> 'REFUNDED'
      GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ category: string; units: bigint; revenue: bigint }[]>`
      SELECT c."nameEn" AS category, SUM(i.quantity)::bigint AS units, SUM(i."lineTotalCents")::bigint AS revenue
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" JOIN "Product" p ON p.id = i."productId" JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."paidAt" BETWEEN ${start} AND ${end} AND o.status <> 'REFUNDED' AND i."fulfillmentStatus" <> 'CANCELLED'
      GROUP BY 1 ORDER BY revenue DESC`,
    db.$queryRaw<{ shop: string; units: bigint; revenue: bigint }[]>`
      SELECT s."shopName" AS shop, SUM(i.quantity)::bigint AS units, SUM(i."lineTotalCents")::bigint AS revenue
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" JOIN "SellerProfile" s ON s.id = i."sellerId"
      WHERE o."paidAt" BETWEEN ${start} AND ${end} AND o.status <> 'REFUNDED' AND i."fulfillmentStatus" <> 'CANCELLED'
      GROUP BY 1 ORDER BY revenue DESC LIMIT 20`,
  ]);
  const num = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])));
  ok(res, { from: start, to: end, byDay: num(byDay), byCategory: num(byCategory), bySeller: num(bySeller) });
});

adminRouter.get("/audit-logs", async (req, res) => {
  const { page, pageSize } = parseQuery(adminListQuerySchema, req);
  const [total, items] = await Promise.all([
    db.auditLog.count(),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { actor: { select: { name: true, email: true } } } }),
  ]);
  ok(res, items, { meta: paginate(page, pageSize, total) });
});

// ─── Users ──────────────────────────────────────────────────────────────────

adminRouter.get("/users", async (req, res) => {
  const { page, pageSize, q, role, status } = parseQuery(adminListQuerySchema, req);
  const where: Prisma.UserWhereInput = {
    ...(q ? { OR: [{ email: contains(q) }, { name: contains(q) }, { phone: { contains: q } }] } : {}),
    ...(role ? { role } : {}),
    ...(status === "ACTIVE" || status === "SUSPENDED" ? { status } : {}),
  };
  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { sellerProfile: { select: { id: true, shopName: true, slug: true, status: true } }, _count: { select: { orders: true } } },
    }),
  ]);
  ok(res, users.map((u) => ({ ...toPublicUser(u, u.sellerProfile), orderCount: u._count.orders, lastLoginAt: u.lastLoginAt })), {
    meta: paginate(page, pageSize, total),
  });
});

adminRouter.patch("/users/:id", async (req, res) => {
  const id = param(req, "id");
  const actor = currentUser(req);
  const input = parseBody(adminUpdateUserSchema, req);
  if (id === actor.id && (input.status === "SUSPENDED" || (input.role && input.role !== "ADMIN"))) {
    throw forbidden("You cannot suspend or demote your own account");
  }
  const target = await db.user.findUnique({ where: { id }, include: { sellerProfile: true } });
  if (!target) throw notFound("User");
  if (input.role === "SELLER" && target.sellerProfile?.status !== "APPROVED") {
    throw unprocessable("Approve the user's seller application instead of setting the role directly", "SELLER_NOT_APPROVED");
  }
  const updated = await db.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id }, data: input });
    // Suspension signs the user out everywhere.
    if (input.status === "SUSPENDED") await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return u;
  });
  await audit(actor.id, "USER_UPDATED", "User", id, input);
  ok(res, toPublicUser(updated));
});

// ─── Sellers ────────────────────────────────────────────────────────────────

adminRouter.get("/sellers", async (req, res) => {
  const { page, pageSize, q, status } = parseQuery(adminListQuerySchema, req);
  const where: Prisma.SellerProfileWhereInput = {
    ...(status && ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].includes(status) ? { status: status as "PENDING" } : {}),
    ...(q ? { OR: [{ shopName: contains(q) }, { user: { email: contains(q) } }, { city: contains(q) }] } : {}),
  };
  const [total, items] = await Promise.all([
    db.sellerProfile.count({ where }),
    db.sellerProfile.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { user: { select: { id: true, name: true, email: true } }, _count: { select: { products: true } } },
    }),
  ]);
  ok(res, items, { meta: paginate(page, pageSize, total) });
});

adminRouter.patch("/sellers/:id", async (req, res) => {
  const id = param(req, "id");
  const { status, note } = parseBody(sellerDecisionSchema, req);
  const seller = await db.sellerProfile.findUnique({ where: { id }, include: { user: true } });
  if (!seller) throw notFound("Seller");
  const updated = await db.$transaction(async (tx) => {
    const s = await tx.sellerProfile.update({
      where: { id },
      data: { status, reviewNote: note ?? null, ...(status === "APPROVED" && !seller.approvedAt ? { approvedAt: new Date() } : {}) },
    });
    // Approval grants the SELLER role; admins keep theirs.
    if (status === "APPROVED" && seller.user.role === "BUYER") {
      await tx.user.update({ where: { id: seller.userId }, data: { role: "SELLER" } });
    }
    return s;
  });
  await audit(currentUser(req).id, `SELLER_${status}`, "SellerProfile", id, { note });
  ok(res, updated);
});

// ─── Product moderation ─────────────────────────────────────────────────────

adminRouter.get("/products", async (req, res) => {
  const { page, pageSize, q, status } = parseQuery(adminListQuerySchema, req);
  const where: Prisma.ProductWhereInput = {
    deletedAt: null,
    ...(status && ["DRAFT", "ACTIVE", "ARCHIVED"].includes(status) ? { status: status as "ACTIVE" } : {}),
    ...(q ? { OR: [{ name: contains(q) }, { nameAm: { contains: q } }, { seller: { shopName: contains(q) } }] } : {}),
  };
  const [total, items] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, slug: true, name: true, nameAm: true, priceCents: true, stock: true, status: true, moderationNote: true, createdAt: true,
        images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
        seller: { select: { shopName: true, slug: true } },
        category: { select: { nameEn: true } },
      },
    }),
  ]);
  ok(res, items, { meta: paginate(page, pageSize, total) });
});

adminRouter.patch("/products/:id", async (req, res) => {
  const id = param(req, "id");
  const { action, note } = parseBody(moderateProductSchema, req);
  const product = await db.product.findFirst({ where: { id, deletedAt: null } });
  if (!product) throw notFound("Product");
  const updated = await db.product.update({
    where: { id },
    data: action === "archive" ? { status: "ARCHIVED", moderationNote: note ?? "Removed by moderation" } : { status: "ACTIVE", moderationNote: null },
    select: { id: true, status: true, moderationNote: true },
  });
  await audit(currentUser(req).id, action === "archive" ? "PRODUCT_ARCHIVED" : "PRODUCT_RESTORED", "Product", id, { note });
  ok(res, updated);
});

// ─── Categories ─────────────────────────────────────────────────────────────

adminRouter.get("/categories", async (_req, res) => ok(res, await listCategories({ includeInactive: true })));
adminRouter.post("/categories", async (req, res) => {
  const category = await createCategory(parseBody(categorySchema, req));
  await audit(currentUser(req).id, "CATEGORY_CREATED", "Category", category.id);
  created(res, category);
});
adminRouter.patch("/categories/:id", async (req, res) => {
  const category = await updateCategory(param(req, "id"), parseBody(updateCategorySchema, req));
  await audit(currentUser(req).id, "CATEGORY_UPDATED", "Category", category.id);
  ok(res, category);
});
adminRouter.delete("/categories/:id", async (req, res) => {
  await deleteCategory(param(req, "id"));
  await audit(currentUser(req).id, "CATEGORY_DELETED", "Category", param(req, "id"));
  ok(res, { deleted: true });
});

// ─── Orders & payments ──────────────────────────────────────────────────────

adminRouter.get("/orders", async (req, res) => {
  const { page, pageSize, q, status } = parseQuery(adminListQuerySchema, req);
  const where: Prisma.OrderWhereInput = {
    ...(status && (ORDER_STATUSES as readonly string[]).includes(status) ? { status: status as (typeof ORDER_STATUSES)[number] } : {}),
    ...(q ? { OR: [{ orderNumber: contains(q) }, { buyer: { email: contains(q) } }, { shippingPhone: { contains: q } }] } : {}),
  };
  const [total, items] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { buyer: { select: { name: true, email: true } }, _count: { select: { items: true } } },
    }),
  ]);
  ok(res, items, { meta: paginate(page, pageSize, total) });
});

adminRouter.get("/orders/:id", async (req, res) => {
  const order = await db.order.findUnique({
    where: { id: param(req, "id") },
    include: {
      buyer: { select: { id: true, name: true, email: true, phone: true } },
      items: { include: { seller: { select: { shopName: true } } } },
      payments: { include: { events: { orderBy: { createdAt: "asc" } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!order) throw notFound("Order");
  ok(res, order);
});

adminRouter.get("/payments", async (req, res) => {
  const { page, pageSize, q, status } = parseQuery(adminListQuerySchema, req);
  const where: Prisma.PaymentWhereInput = {
    ...(status === "REQUIRES_REFUND"
      ? { requiresRefund: true }
      : status && (PAYMENT_STATUSES as readonly string[]).includes(status)
        ? { status: status as (typeof PAYMENT_STATUSES)[number] }
        : {}),
    ...(q ? { OR: [{ txRef: contains(q) }, { providerReference: contains(q) }, { order: { orderNumber: contains(q) } }] } : {}),
  };
  const [total, items, totals] = await Promise.all([
    db.payment.count({ where }),
    db.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { order: { select: { id: true, orderNumber: true, status: true, buyer: { select: { name: true, email: true } } } } },
    }),
    db.payment.groupBy({ by: ["status"], _count: true, _sum: { amountCents: true } }),
  ]);
  ok(
    res,
    { items, totals: totals.map((t) => ({ status: t.status, count: t._count, amountCents: t._sum.amountCents ?? 0 })) },
    { meta: paginate(page, pageSize, total) },
  );
});

adminRouter.post("/payments/:id/refund", async (req, res) => {
  const { reason } = parseBody(refundSchema, req);
  const { amount } = parseBody(z.object({ amount: z.coerce.number().positive().optional() }), req);
  ok(res, await refundPayment(param(req, "id"), currentUser(req).id, { reason, amountCents: amount ? Math.round(amount * 100) : undefined }));
});

// ─── Search vocabulary ──────────────────────────────────────────────────────

adminRouter.get("/search/synonyms", async (_req, res) => ok(res, await db.searchSynonym.findMany({ orderBy: { term: "asc" } })));
adminRouter.post("/search/synonyms", async (req, res) => {
  const input = parseBody(synonymSchema, req);
  if (await db.searchSynonym.findUnique({ where: { term: input.term } })) throw conflict("This term already exists");
  const row = await db.searchSynonym.create({ data: input });
  invalidateDictionary();
  await audit(currentUser(req).id, "SYNONYM_CREATED", "SearchSynonym", row.id, { term: row.term });
  created(res, row);
});
adminRouter.patch("/search/synonyms/:id", async (req, res) => {
  const row = await db.searchSynonym.update({ where: { id: param(req, "id") }, data: parseBody(synonymSchema.partial(), req) });
  invalidateDictionary();
  ok(res, row);
});
adminRouter.delete("/search/synonyms/:id", async (req, res) => {
  await db.searchSynonym.delete({ where: { id: param(req, "id") } });
  invalidateDictionary();
  ok(res, { deleted: true });
});
adminRouter.post("/search/reindex", async (req, res) => {
  const count = await reindexAll();
  await audit(currentUser(req).id, "SEARCH_REINDEXED", "Product", null, { count });
  ok(res, { reindexed: count });
});

// ─── Settings ───────────────────────────────────────────────────────────────

adminRouter.get("/settings", async (_req, res) => ok(res, await getSettings()));
adminRouter.put("/settings", async (req, res) => {
  const next = await updateSettings(parseBody(platformSettingsSchema, req), currentUser(req).id);
  await audit(currentUser(req).id, "SETTINGS_UPDATED", "PlatformSetting", "platform");
  ok(res, next);
});
