import { db } from "@mnalesh/database";
import { notFound, unprocessable } from "../../common/errors";
import { productCardInclude, toProductCard } from "../search/search.service";
import { deliveryFeeFor, getSettings } from "../platform/settings.service";

const MAX_LINE_QUANTITY = 99;

async function cartIdFor(userId: string): Promise<string> {
  const cart = await db.cart.upsert({ where: { userId }, create: { userId }, update: {}, select: { id: true } });
  return cart.id;
}

/** Shoppable = active, not deleted, approved seller, active category. */
async function shoppableProduct(productId: string) {
  const product = await db.product.findFirst({
    where: { id: productId, status: "ACTIVE", deletedAt: null, seller: { status: "APPROVED" }, category: { isActive: true } },
    include: { seller: { select: { userId: true } } },
  });
  if (!product) throw notFound("Product");
  return product;
}

/**
 * Cart with live prices and availability. Prices always come from the product table, so a price
 * change between adding to cart and checkout is reflected (and re-checked at checkout).
 */
export async function getCart(userId: string) {
  const cart = await db.cart.findUnique({
    where: { userId },
    include: { items: { orderBy: { createdAt: "asc" }, include: { product: { include: productCardInclude } } } },
  });
  const settings = await getSettings();
  const items = (cart?.items ?? []).map((item) => {
    const p = item.product;
    const available = p.status === "ACTIVE" && !p.deletedAt && p.stock > 0;
    return {
      id: item.id,
      quantity: item.quantity,
      product: toProductCard(p),
      available,
      /** Quantity exceeds current stock — the buyer must reduce it before checkout. */
      exceedsStock: item.quantity > p.stock,
      lineTotalCents: p.priceCents * item.quantity,
    };
  });
  const subtotalCents = items.filter((i) => i.available).reduce((sum, i) => sum + i.lineTotalCents, 0);
  const deliveryFeeCents = deliveryFeeFor(subtotalCents, settings);
  return {
    items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    subtotalCents,
    deliveryFeeCents,
    totalCents: subtotalCents + deliveryFeeCents,
    freeDeliveryThresholdCents: settings.freeDeliveryThresholdCents,
    currency: "ETB",
  };
}

export async function addItem(userId: string, productId: string, quantity: number) {
  const product = await shoppableProduct(productId);
  if (product.seller.userId === userId) throw unprocessable("You cannot buy your own product", "OWN_PRODUCT");
  const cartId = await cartIdFor(userId);
  const existing = await db.cartItem.findUnique({ where: { cartId_productId: { cartId, productId } } });
  const next = Math.min((existing?.quantity ?? 0) + quantity, MAX_LINE_QUANTITY);
  if (next > product.stock) {
    throw unprocessable(
      product.stock === 0 ? "This product is out of stock" : `Only ${product.stock} left in stock`,
      "INSUFFICIENT_STOCK",
    );
  }
  await db.cartItem.upsert({
    where: { cartId_productId: { cartId, productId } },
    create: { cartId, productId, quantity: next },
    update: { quantity: next },
  });
  return getCart(userId);
}

export async function setQuantity(userId: string, itemId: string, quantity: number) {
  const item = await db.cartItem.findFirst({ where: { id: itemId, cart: { userId } }, include: { product: true } });
  if (!item) throw notFound("Cart item");
  if (quantity > item.product.stock) throw unprocessable(`Only ${item.product.stock} left in stock`, "INSUFFICIENT_STOCK");
  await db.cartItem.update({ where: { id: itemId }, data: { quantity } });
  return getCart(userId);
}

export async function removeItem(userId: string, itemId: string) {
  const result = await db.cartItem.deleteMany({ where: { id: itemId, cart: { userId } } });
  if (result.count === 0) throw notFound("Cart item");
  return getCart(userId);
}

export async function clearCart(userId: string) {
  await db.cartItem.deleteMany({ where: { cart: { userId } } });
  return getCart(userId);
}

/** Merge a guest (browser-stored) cart after sign-in. Unavailable items are skipped, quantities capped at stock. */
export async function mergeGuestCart(userId: string, items: { productId: string; quantity: number }[]) {
  const cartId = await cartIdFor(userId);
  for (const line of items) {
    const product = await db.product.findFirst({
      where: { id: line.productId, status: "ACTIVE", deletedAt: null, seller: { status: "APPROVED" } },
      include: { seller: { select: { userId: true } } },
    });
    if (!product || product.stock === 0 || product.seller.userId === userId) continue;
    const existing = await db.cartItem.findUnique({ where: { cartId_productId: { cartId, productId: product.id } } });
    const quantity = Math.min(Math.max(existing?.quantity ?? 0, line.quantity), product.stock, MAX_LINE_QUANTITY);
    await db.cartItem.upsert({
      where: { cartId_productId: { cartId, productId: product.id } },
      create: { cartId, productId: product.id, quantity },
      update: { quantity },
    });
  }
  return getCart(userId);
}
