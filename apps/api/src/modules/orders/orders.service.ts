import { randomBytes } from "node:crypto";
import { db, Prisma, type FulfillmentStatus, type OrderStatus } from "@mnalesh/database";
import { FULFILLMENT_TRANSITIONS, ORDER_STATUSES, FULFILLMENT_STATUSES } from "@mnalesh/validators";
import type { z } from "zod";
import type { checkoutSchema, fulfillmentUpdateSchema } from "@mnalesh/validators";
import { env } from "../../config/env";
import { conflict, notFound, unprocessable } from "../../common/errors";
import { paginate } from "../../common/http";
import { logger } from "../../common/logger";
import { deliveryFeeFor, getSettings } from "../platform/settings.service";

type Tx = Prisma.TransactionClient;

const isOrderStatus = (s: string | undefined): s is OrderStatus => !!s && (ORDER_STATUSES as readonly string[]).includes(s);
const isFulfillmentStatus = (s: string | undefined): s is FulfillmentStatus =>
  !!s && (FULFILLMENT_STATUSES as readonly string[]).includes(s);

function newOrderNumber(): string {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return `MN${ymd}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export const orderInclude = {
  items: { orderBy: { createdAt: "asc" } },
  payments: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true, txRef: true, status: true, amountCents: true, currency: true, method: true,
      createdAt: true, verifiedAt: true, refundedCents: true,
    },
  },
} satisfies Prisma.OrderInclude;

// ─── Checkout ───────────────────────────────────────────────────────────────

type Shipping = { fullName: string; phone: string; city: string; subCity?: string | null; line1: string; notes?: string | null };

/**
 * Turn the buyer's cart into an order, atomically:
 *  - every price comes from the database (client-supplied prices are never accepted);
 *  - stock is reserved with a conditional decrement (`stock >= qty`), so two buyers can never
 *    both take the last unit;
 *  - the cart is cleared in the same transaction.
 * The order then waits for payment until `paymentDueAt`; unpaid orders are expired and their
 * stock released by `expireUnpaidOrders`.
 */
export async function checkout(userId: string, input: z.output<typeof checkoutSchema>) {
  const cart = await db.cart.findUnique({ where: { userId }, include: { items: { orderBy: { createdAt: "asc" } } } });
  if (!cart || cart.items.length === 0) throw unprocessable("Your cart is empty", "CART_EMPTY");

  let shipping: Shipping;
  if (input.addressId) {
    const address = await db.address.findFirst({ where: { id: input.addressId, userId } });
    if (!address) throw notFound("Address");
    shipping = address;
  } else {
    shipping = input.shipping!;
  }
  const settings = await getSettings();

  return db.$transaction(async (tx) => {
    const lines: Prisma.OrderItemCreateManyOrderInput[] = [];
    const movements: { productId: string; delta: number; quantityAfter: number }[] = [];
    for (const item of cart.items) {
      const reserved = await tx.$queryRaw<
        { id: string; name: string; nameAm: string | null; priceCents: number; sellerId: string; stock: number; sellerUserId: string }[]
      >`
        UPDATE "Product" p SET stock = p.stock - ${item.quantity}, "updatedAt" = now()
        FROM "SellerProfile" s, "Category" c
        WHERE p.id = ${item.productId}
          AND s.id = p."sellerId" AND c.id = p."categoryId"
          AND p.status = 'ACTIVE' AND p."deletedAt" IS NULL AND s.status = 'APPROVED' AND c."isActive" = true
          AND p.stock >= ${item.quantity}
        RETURNING p.id, p.name, p."nameAm", p."priceCents", p."sellerId", p.stock, s."userId" AS "sellerUserId"`;
      const product = reserved[0];
      if (!product) {
        const p = await tx.product.findUnique({ where: { id: item.productId }, select: { name: true, stock: true, status: true, deletedAt: true } });
        const available = p && p.status === "ACTIVE" && !p.deletedAt;
        throw conflict(
          available ? `"${p.name}" has only ${p.stock} left. Please update your cart.` : "A product in your cart is no longer available",
          "INSUFFICIENT_STOCK",
        );
      }
      if (product.sellerUserId === userId) throw unprocessable("You cannot buy your own product", "OWN_PRODUCT");
      const image = await tx.productImage.findFirst({ where: { productId: product.id }, orderBy: { sortOrder: "asc" } });
      lines.push({
        productId: product.id,
        sellerId: product.sellerId,
        productName: product.name,
        productNameAm: product.nameAm,
        imageUrl: image?.url ?? null,
        unitPriceCents: product.priceCents,
        quantity: item.quantity,
        lineTotalCents: product.priceCents * item.quantity,
      });
      movements.push({ productId: product.id, delta: -item.quantity, quantityAfter: product.stock });
    }

    const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
    const deliveryFeeCents = deliveryFeeFor(subtotalCents, settings);
    const order = await tx.order.create({
      data: {
        orderNumber: newOrderNumber(),
        buyerId: userId,
        subtotalCents,
        deliveryFeeCents,
        totalCents: subtotalCents + deliveryFeeCents,
        shippingFullName: shipping.fullName,
        shippingPhone: shipping.phone,
        shippingCity: shipping.city,
        shippingSubCity: shipping.subCity ?? null,
        shippingLine1: shipping.line1,
        shippingNotes: shipping.notes ?? null,
        buyerNote: input.buyerNote,
        paymentDueAt: new Date(Date.now() + env.ORDER_PAYMENT_TTL_MINUTES * 60_000),
        items: { createMany: { data: lines } },
      },
      include: orderInclude,
    });
    await tx.stockMovement.createMany({
      data: movements.map((m) => ({ ...m, reason: "ORDER_RESERVED" as const, orderId: order.id, actorId: userId })),
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    if (!input.addressId && input.saveAddress) {
      const hasDefault = (await tx.address.count({ where: { userId, isDefault: true } })) > 0;
      await tx.address.create({
        data: {
          userId, fullName: shipping.fullName, phone: shipping.phone, city: shipping.city,
          subCity: shipping.subCity ?? null, line1: shipping.line1, notes: shipping.notes ?? null, isDefault: !hasDefault,
        },
      });
    }
    return order;
  });
}

// ─── Stock & status helpers ─────────────────────────────────────────────────

/** Return reserved stock for the given (not yet shipped) items. */
export async function releaseStock(
  tx: Tx,
  items: { productId: string; quantity: number }[],
  actorId: string | null,
  orderId: string,
) {
  for (const item of items) {
    const [row] = await tx.$queryRaw<{ stock: number }[]>`
      UPDATE "Product" SET stock = stock + ${item.quantity}, "updatedAt" = now() WHERE id = ${item.productId} RETURNING stock`;
    await tx.stockMovement.create({
      data: { productId: item.productId, delta: item.quantity, quantityAfter: row?.stock ?? 0, reason: "ORDER_RELEASED", orderId, actorId },
    });
  }
}

/** Derive the order status from its items once payment has been received. */
export function deriveOrderStatus(current: OrderStatus, items: { fulfillmentStatus: FulfillmentStatus }[]): OrderStatus {
  if (current === "PENDING_PAYMENT" || current === "CANCELLED" || current === "REFUNDED") return current;
  const active = items.filter((i) => i.fulfillmentStatus !== "CANCELLED");
  if (active.length === 0) return "CANCELLED";
  if (active.every((i) => i.fulfillmentStatus === "DELIVERED")) return "DELIVERED";
  if (active.every((i) => i.fulfillmentStatus === "SHIPPED" || i.fulfillmentStatus === "DELIVERED")) return "SHIPPED";
  if (active.some((i) => i.fulfillmentStatus !== "PENDING")) return "PROCESSING";
  return "PAID";
}

async function syncOrderStatus(tx: Tx, orderId: string): Promise<OrderStatus> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const next = deriveOrderStatus(order.status, order.items);
  if (next !== order.status) {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: next,
        ...(next === "DELIVERED" ? { deliveredAt: new Date() } : {}),
        ...(next === "CANCELLED" ? { cancelledAt: new Date(), cancelReason: "All items were cancelled by the seller" } : {}),
      },
    });
  }
  return next;
}

// ─── Buyer ──────────────────────────────────────────────────────────────────

export async function listBuyerOrders(userId: string, page: number, pageSize: number, status?: string) {
  const where: Prisma.OrderWhereInput = { buyerId: userId, ...(isOrderStatus(status) ? { status } : {}) };
  const [total, items] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({ where, include: orderInclude, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { items, meta: paginate(page, pageSize, total) };
}

export async function getBuyerOrder(userId: string, orderId: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, buyerId: userId },
    include: {
      payments: orderInclude.payments,
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          review: { select: { id: true, rating: true } },
          seller: { select: { shopName: true, slug: true } },
          product: { select: { slug: true } },
        },
      },
    },
  });
  if (!order) throw notFound("Order");
  return order;
}

/** Buyers can cancel only before paying; paid orders are refunded by an administrator. */
/**
 * Buyer cancels an unpaid order. Pending payments are verified with Chapa first, so a buyer who
 * paid moments ago (webhook not yet received) gets a "paid" order instead of a cancellation. If
 * the provider cannot be reached the error propagates and nothing is cancelled.
 */
export async function cancelByBuyer(
  userId: string,
  orderId: string,
  reason: string | undefined,
  verifyPending: (txRef: string) => Promise<unknown>,
) {
  const existing = await db.order.findFirst({
    where: { id: orderId, buyerId: userId },
    include: { payments: { where: { status: "PENDING" }, select: { txRef: true } } },
  });
  if (!existing) throw notFound("Order");
  if (existing.status === "PENDING_PAYMENT") {
    for (const payment of existing.payments) await verifyPending(payment.txRef);
  }
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== "PENDING_PAYMENT") {
    throw unprocessable("Only unpaid orders can be cancelled. Contact support for a refund.", "ORDER_NOT_CANCELLABLE");
  }
  const cancelled = await cancelUnpaidOrder(orderId, reason ?? "Cancelled by buyer", userId);
  if (!cancelled) throw conflict("The order status changed (it may have just been paid). Refresh and try again.");
  return getBuyerOrder(userId, orderId);
}

/**
 * Cancel an unpaid order and release its stock. The conditional status update means this can never
 * race with a payment confirmation: whichever commits first wins, and the loser sees count = 0.
 */
export async function cancelUnpaidOrder(orderId: string, reason: string, actorId: string | null): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason },
    });
    if (claimed.count === 0) return false;
    const items = await tx.orderItem.findMany({ where: { orderId } });
    await tx.orderItem.updateMany({ where: { orderId }, data: { fulfillmentStatus: "CANCELLED" } });
    await releaseStock(tx, items, actorId, orderId);
    await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "CANCELLED", failureReason: reason } });
    return true;
  });
}

/** Buyer confirms receipt of shipped items. */
export async function confirmDelivery(userId: string, orderId: string) {
  const order = await db.order.findFirst({ where: { id: orderId, buyerId: userId } });
  if (!order) throw notFound("Order");
  if (!["SHIPPED", "PROCESSING"].includes(order.status)) {
    throw unprocessable("This order has no shipped items to confirm", "INVALID_ORDER_STATE");
  }
  await db.$transaction(async (tx) => {
    const updated = await tx.orderItem.updateMany({
      where: { orderId, fulfillmentStatus: "SHIPPED" },
      data: { fulfillmentStatus: "DELIVERED", deliveredAt: new Date() },
    });
    if (updated.count === 0) throw unprocessable("No shipped items to confirm yet", "NOTHING_SHIPPED");
    await syncOrderStatus(tx, orderId);
  });
  return getBuyerOrder(userId, orderId);
}

// ─── Seller ─────────────────────────────────────────────────────────────────

/** Orders containing the seller's items. Only orders that have been paid are shown to sellers. */
export async function listSellerOrders(sellerId: string, page: number, pageSize: number, fulfillment?: string) {
  const itemWhere: Prisma.OrderItemWhereInput = {
    sellerId,
    ...(isFulfillmentStatus(fulfillment) ? { fulfillmentStatus: fulfillment } : {}),
  };
  const where: Prisma.OrderWhereInput = { paidAt: { not: null }, items: { some: itemWhere } };
  const [total, orders] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      orderBy: { paidAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: { where: { sellerId }, orderBy: { createdAt: "asc" } }, buyer: { select: { name: true } } },
    }),
  ]);
  return {
    items: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      paidAt: o.paidAt,
      createdAt: o.createdAt,
      buyerName: o.buyer.name,
      shipping: {
        fullName: o.shippingFullName,
        phone: o.shippingPhone,
        city: o.shippingCity,
        subCity: o.shippingSubCity,
        line1: o.shippingLine1,
        notes: o.shippingNotes,
      },
      buyerNote: o.buyerNote,
      items: o.items,
      sellerTotalCents: o.items.filter((i) => i.fulfillmentStatus !== "CANCELLED").reduce((s, i) => s + i.lineTotalCents, 0),
    })),
    meta: paginate(page, pageSize, total),
  };
}

/**
 * Seller moves one of their items through fulfilment. Enforces the transition table and that the
 * order has actually been paid — fixing the reference project's flaw (GC B3) where an unpaid order
 * could be marked ready to ship.
 */
export async function updateFulfillment(
  sellerId: string,
  actorId: string,
  itemId: string,
  input: z.output<typeof fulfillmentUpdateSchema>,
) {
  return db.$transaction(async (tx) => {
    const item = await tx.orderItem.findFirst({ where: { id: itemId, sellerId }, include: { order: true } });
    if (!item) throw notFound("Order item");
    if (!["PAID", "PROCESSING", "SHIPPED"].includes(item.order.status)) {
      throw unprocessable(
        `Items cannot be updated while the order is ${item.order.status.toLowerCase().replace("_", " ")}`,
        "ORDER_NOT_ACTIONABLE",
      );
    }
    if (!FULFILLMENT_TRANSITIONS[item.fulfillmentStatus].includes(input.status)) {
      throw unprocessable(`Cannot change an item from ${item.fulfillmentStatus} to ${input.status}`, "INVALID_TRANSITION");
    }
    const claimed = await tx.orderItem.updateMany({
      where: { id: itemId, fulfillmentStatus: item.fulfillmentStatus },
      data: {
        fulfillmentStatus: input.status,
        trackingNote: input.trackingNote ?? item.trackingNote,
        ...(input.status === "SHIPPED" ? { shippedAt: new Date() } : {}),
        ...(input.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
      },
    });
    if (claimed.count === 0) throw conflict("This item was updated by someone else. Refresh and try again.");

    if (input.status === "CANCELLED") {
      // A paid item cancelled by the seller: restock it and flag the payment for a (partial) refund.
      await releaseStock(tx, [item], actorId, item.orderId);
      await tx.payment.updateMany({ where: { orderId: item.orderId, status: "SUCCESS" }, data: { requiresRefund: true } });
      await tx.auditLog.create({
        data: {
          actorId,
          action: "ORDER_ITEM_CANCELLED_AFTER_PAYMENT",
          entityType: "OrderItem",
          entityId: itemId,
          metadata: { orderId: item.orderId, refundDueCents: item.lineTotalCents },
        },
      });
      logger.warn({ itemId, orderId: item.orderId }, "Seller cancelled a paid item; refund required");
    }
    const orderStatus = await syncOrderStatus(tx, item.orderId);
    const updated = await tx.orderItem.findUniqueOrThrow({ where: { id: itemId } });
    return { item: updated, orderStatus };
  });
}

// ─── Expiry ─────────────────────────────────────────────────────────────────

/**
 * Cancel orders not paid in time and release their stock. Every pending payment is first
 * re-verified with Chapa, so a late webhook can never cause a paid order to be cancelled; if the
 * provider cannot be reached, the order is left for the next run.
 */
export async function expireUnpaidOrders(
  verifyPending: (txRef: string) => Promise<unknown>,
): Promise<{ expired: number; checked: number }> {
  const due = await db.order.findMany({
    where: { status: "PENDING_PAYMENT", paymentDueAt: { lt: new Date() } },
    include: { payments: { where: { status: "PENDING" }, select: { txRef: true } } },
    orderBy: { paymentDueAt: "asc" },
    take: 100,
  });
  let expired = 0;
  for (const order of due) {
    let verified = true;
    for (const payment of order.payments) {
      try {
        await verifyPending(payment.txRef);
      } catch (err) {
        verified = false;
        logger.warn({ err, txRef: payment.txRef }, "Expiry: could not verify a pending payment; will retry later");
      }
    }
    if (!verified) continue;
    if (await cancelUnpaidOrder(order.id, "Payment not completed in time", null)) expired += 1;
  }
  return { expired, checked: due.length };
}
