import { Router } from "express";
import { db } from "@mnalesh/database";
import {
  addToCartSchema,
  cancelOrderSchema,
  checkoutSchema,
  mergeCartSchema,
  paginationSchema,
  reviewSchema,
  updateCartItemSchema,
} from "@mnalesh/validators";
import { z } from "zod";
import { conflict, notFound, unprocessable } from "../../common/errors";
import { created, ok, param, parseBody, parseQuery } from "../../common/http";
import { authenticate, currentUser } from "../../middleware/auth";
import * as cart from "../cart/cart.service";
import { productCardInclude, toProductCard } from "../search/search.service";
import { processVerification } from "../payments/payments.service";
import * as orders from "./orders.service";

// ─── Cart ───────────────────────────────────────────────────────────────────

export const cartRouter = Router();
cartRouter.use(authenticate);

cartRouter.get("/", async (req, res) => ok(res, await cart.getCart(currentUser(req).id)));
cartRouter.post("/items", async (req, res) => {
  const { productId, quantity } = parseBody(addToCartSchema, req);
  ok(res, await cart.addItem(currentUser(req).id, productId, quantity));
});
cartRouter.patch("/items/:id", async (req, res) => {
  const { quantity } = parseBody(updateCartItemSchema, req);
  ok(res, await cart.setQuantity(currentUser(req).id, param(req, "id"), quantity));
});
cartRouter.delete("/items/:id", async (req, res) => ok(res, await cart.removeItem(currentUser(req).id, param(req, "id"))));
cartRouter.delete("/", async (req, res) => ok(res, await cart.clearCart(currentUser(req).id)));
cartRouter.post("/merge", async (req, res) => {
  const { items } = parseBody(mergeCartSchema, req);
  ok(res, await cart.mergeGuestCart(currentUser(req).id, items));
});

// ─── Checkout & buyer orders ────────────────────────────────────────────────

export const ordersRouter = Router();
ordersRouter.use(authenticate);

ordersRouter.post("/checkout", async (req, res) => {
  created(res, await orders.checkout(currentUser(req).id, parseBody(checkoutSchema, req)));
});

ordersRouter.get("/", async (req, res) => {
  const { page, pageSize } = parseQuery(paginationSchema, req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const result = await orders.listBuyerOrders(currentUser(req).id, page, pageSize, status);
  ok(res, result.items, { meta: result.meta });
});

ordersRouter.get("/:id", async (req, res) => ok(res, await orders.getBuyerOrder(currentUser(req).id, param(req, "id"))));

ordersRouter.post("/:id/cancel", async (req, res) => {
  const { reason } = parseBody(cancelOrderSchema, req);
  ok(res, await orders.cancelByBuyer(currentUser(req).id, param(req, "id"), reason, (txRef) => processVerification(txRef, "VERIFY")));
});

ordersRouter.post("/:id/confirm-delivery", async (req, res) => {
  ok(res, await orders.confirmDelivery(currentUser(req).id, param(req, "id")));
});

// ─── Wishlist ───────────────────────────────────────────────────────────────

export const wishlistRouter = Router();
wishlistRouter.use(authenticate);

wishlistRouter.get("/", async (req, res) => {
  const items = await db.wishlistItem.findMany({
    where: { userId: currentUser(req).id, product: { deletedAt: null } },
    orderBy: { createdAt: "desc" },
    include: { product: { include: productCardInclude } },
  });
  ok(res, items.map((i) => ({ id: i.id, addedAt: i.createdAt, product: toProductCard(i.product) })));
});

wishlistRouter.post("/", async (req, res) => {
  const { productId } = parseBody(z.object({ productId: z.string().min(1) }), req);
  const product = await db.product.findFirst({ where: { id: productId, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
  if (!product) throw notFound("Product");
  const item = await db.wishlistItem.upsert({
    where: { userId_productId: { userId: currentUser(req).id, productId } },
    create: { userId: currentUser(req).id, productId },
    update: {},
  });
  created(res, item);
});

wishlistRouter.delete("/:productId", async (req, res) => {
  await db.wishlistItem.deleteMany({ where: { userId: currentUser(req).id, productId: param(req, "productId") } });
  ok(res, { removed: true });
});

// ─── Reviews ────────────────────────────────────────────────────────────────

export const reviewsRouter = Router();
reviewsRouter.use(authenticate);

/** Only buyers who received the item can review it — one review per product per buyer. */
reviewsRouter.post("/", async (req, res) => {
  const input = parseBody(reviewSchema, req);
  const userId = currentUser(req).id;
  const item = await db.orderItem.findFirst({ where: { id: input.orderItemId, order: { buyerId: userId } } });
  if (!item) throw notFound("Order item");
  if (item.fulfillmentStatus !== "DELIVERED") throw unprocessable("You can review an item once it has been delivered", "NOT_DELIVERED");
  const existing = await db.review.findUnique({ where: { productId_userId: { productId: item.productId, userId } } });
  if (existing) throw conflict("You have already reviewed this product", "ALREADY_REVIEWED");

  const review = await db.$transaction(async (tx) => {
    const r = await tx.review.create({
      data: { productId: item.productId, userId, orderItemId: item.id, rating: input.rating, comment: input.comment },
    });
    const agg = await tx.review.aggregate({ where: { productId: item.productId }, _avg: { rating: true }, _count: true });
    await tx.product.update({
      where: { id: item.productId },
      data: { ratingAverage: agg._avg.rating ?? 0, ratingCount: agg._count },
    });
    return r;
  });
  created(res, review);
});
