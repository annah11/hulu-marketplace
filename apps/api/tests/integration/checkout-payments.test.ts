import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@mnalesh/database";
import {
  api, auth, checkoutWith, createAdmin, createCategory, createProduct, createSeller, gateway, registerUser,
  resetDb, signWebhook, type TestUser,
} from "../helpers";

let admin: TestUser;
let seller: TestUser & { sellerId: string };
let buyer: TestUser;
let categoryId: string;

beforeEach(async () => {
  await resetDb();
  admin = await createAdmin();
  seller = await createSeller(admin);
  buyer = await registerUser("Buyer One");
  categoryId = (await createCategory()).id;
});

const stockOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock;
const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { items: true, payments: true } });

async function paidOrder(quantity = 1, price = 1000) {
  const product = await createProduct(seller, categoryId, { price, stock: 10 });
  const order = await checkoutWith(buyer, product.id, quantity);
  await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id }).expect(201);
  const txRef = gateway.lastTxRef();
  gateway.settle(txRef, { status: "success" });
  await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer)).expect(200);
  return { product, order: await orderOf(order.id), txRef };
}

describe("cart", () => {
  it("adds items, enforces stock and prevents buying your own product", async () => {
    const product = await createProduct(seller, categoryId, { price: 250, stock: 3 });
    const add = await api().post("/api/v1/cart/items").set(auth(buyer)).send({ productId: product.id, quantity: 2 });
    expect(add.body.data).toMatchObject({ itemCount: 2, subtotalCents: 50000 });
    const tooMany = await api().post("/api/v1/cart/items").set(auth(buyer)).send({ productId: product.id, quantity: 2 });
    expect(tooMany.body.error.code).toBe("INSUFFICIENT_STOCK");
    const own = await api().post("/api/v1/cart/items").set(auth(seller)).send({ productId: product.id });
    expect(own.body.error.code).toBe("OWN_PRODUCT");
  });

  it("merges a guest cart after login, capping at stock", async () => {
    const product = await createProduct(seller, categoryId, { stock: 2 });
    const res = await api().post("/api/v1/cart/merge").set(auth(buyer)).send({ items: [{ productId: product.id, quantity: 5 }, { productId: "missing", quantity: 1 }] });
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].quantity).toBe(2);
  });
});

describe("checkout", () => {
  it("prices on the server, adds delivery fee, reserves stock and clears the cart", async () => {
    const product = await createProduct(seller, categoryId, { price: 500, stock: 10 });
    await api().post("/api/v1/cart/items").set(auth(buyer)).send({ productId: product.id, quantity: 3, priceCents: 1 });
    const res = await api()
      .post("/api/v1/orders/checkout")
      .set(auth(buyer))
      .send({
        shipping: { fullName: "Abebe", phone: "0911223344", city: "Addis Ababa", line1: "Bole" },
        totalCents: 1, // ignored — totals always come from the server
        saveAddress: true,
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: "PENDING_PAYMENT", subtotalCents: 150000, deliveryFeeCents: 15000, totalCents: 165000 });
    expect(await stockOf(product.id)).toBe(7);
    expect((await api().get("/api/v1/cart").set(auth(buyer))).body.data.items).toHaveLength(0);
    expect(await db.address.count({ where: { userId: buyer.id } })).toBe(1);
    const movement = await db.stockMovement.findFirstOrThrow({ where: { productId: product.id, reason: "ORDER_RESERVED" } });
    expect(movement.orderId).toBe(res.body.data.id);
  });

  it("waives delivery above the free-delivery threshold", async () => {
    const product = await createProduct(seller, categoryId, { price: 2500 });
    const order = await checkoutWith(buyer, product.id, 1);
    expect(order.deliveryFeeCents).toBe(0);
  });

  it("never oversells the last unit under concurrent checkouts", async () => {
    const product = await createProduct(seller, categoryId, { stock: 1 });
    const other = await registerUser("Buyer Two");
    for (const b of [buyer, other]) await api().post("/api/v1/cart/items").set(auth(b)).send({ productId: product.id });
    const shipping = { fullName: "A B", phone: "0911223344", city: "Addis", line1: "Bole" };
    const results = await Promise.all(
      [buyer, other].map((b) => api().post("/api/v1/orders/checkout").set(auth(b)).send({ shipping })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stockOf(product.id)).toBe(0);
  });

  it("rejects an empty cart", async () => {
    const res = await api().post("/api/v1/orders/checkout").set(auth(buyer)).send({ shipping: { fullName: "A B", phone: "0911223344", city: "Addis", line1: "Bole" } });
    expect(res.body.error.code).toBe("CART_EMPTY");
  });

  it("buyers only see their own orders", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    const intruder = await registerUser();
    expect((await api().get(`/api/v1/orders/${order.id}`).set(auth(intruder))).status).toBe(404);
    expect((await api().post("/api/v1/payments/initialize").set(auth(intruder)).send({ orderId: order.id })).status).toBe(403);
  });
});

describe("Chapa payment", () => {
  it("initializes with the order total from the database and a unique tx_ref", async () => {
    const product = await createProduct(seller, categoryId, { price: 1234.5 });
    const order = await checkoutWith(buyer, product.id, 2);
    const res = await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id, amount: 1 });
    expect(res.status).toBe(201);
    expect(res.body.data.payment.checkoutUrl).toMatch(/^https:\/\/checkout\.chapa\.test/);
    const init = gateway.initialized.at(-1)!;
    expect(init.amountCents).toBe(order.totalCents);
    expect(init.txRef).toMatch(/^MNL-MN\d{6}-[0-9A-F]{6}-[0-9a-f]{8}$/);
    expect(init.callbackUrl).toBe("http://localhost:4000/api/v1/payments/chapa/callback");
    expect(init.phoneNumber).toBe("0911223344");
  });

  it("a redirect alone does not mark the order paid; server verification does", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    const txRef = gateway.lastTxRef();

    const pending = await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer));
    expect(pending.body.data).toMatchObject({ outcome: "pending", orderStatus: "PENDING_PAYMENT" });

    gateway.settle(txRef, { status: "success" });
    const paid = await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer));
    expect(paid.body.data).toMatchObject({ outcome: "paid", paymentStatus: "SUCCESS", orderStatus: "PAID" });
    const again = await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer));
    expect(again.body.data.outcome).toBe("already_processed");
    expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).salesCount).toBe(1);
  });

  it("refuses to mark paid when Chapa reports a different amount", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    const txRef = gateway.lastTxRef();
    gateway.settle(txRef, { status: "success", amountCents: 100 });
    const res = await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer));
    expect(res.body.data.outcome).toBe("mismatch");
    const fresh = await orderOf(order.id);
    expect(fresh.status).toBe("PENDING_PAYMENT");
    expect(fresh.payments[0]).toMatchObject({ status: "FAILED", requiresRefund: true });
  });

  it("refuses a currency mismatch", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    gateway.settle(gateway.lastTxRef(), { status: "success", currency: "USD" });
    const res = await api().get(`/api/v1/payments/verify/${gateway.lastTxRef()}`).set(auth(buyer));
    expect(res.body.data.outcome).toBe("mismatch");
  });

  it("records failed payments and lets the buyer retry with a new reference", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    const first = gateway.lastTxRef();
    gateway.settle(first, { status: "failed" });
    expect((await api().get(`/api/v1/payments/verify/${first}`).set(auth(buyer))).body.data.paymentStatus).toBe("FAILED");
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id }).expect(201);
    expect(gateway.lastTxRef()).not.toBe(first);
  });

  it("does not charge twice when a previous attempt was actually paid", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    gateway.settle(gateway.lastTxRef(), { status: "success" });
    const retry = await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    expect(retry.body.data.alreadyPaid).toBe(true);
    expect(gateway.initialized).toHaveLength(1);
  });
});

describe("Chapa webhook", () => {
  async function pendingPayment() {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    return { order, txRef: gateway.lastTxRef() };
  }

  it("rejects an invalid signature and does not touch the order", async () => {
    const { order, txRef } = await pendingPayment();
    gateway.settle(txRef, { status: "success" });
    const body = JSON.stringify({ event: "charge.success", tx_ref: txRef, status: "success" });
    const res = await api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json").set("x-chapa-signature", "deadbeef").send(body);
    expect(res.status).toBe(401);
    expect((await orderOf(order.id)).status).toBe("PENDING_PAYMENT");
    expect(await db.paymentEvent.count({ where: { outcome: "rejected_signature" } })).toBe(1);
  });

  it("accepts a valid signature, re-verifies and is idempotent across repeated deliveries", async () => {
    const { order, txRef } = await pendingPayment();
    gateway.settle(txRef, { status: "success" });
    const body = JSON.stringify({ event: "charge.success", tx_ref: txRef, status: "success", amount: "100.00" });
    const send = () =>
      api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json").set("x-chapa-signature", signWebhook(body)).send(body);

    const first = await send();
    expect(first.status).toBe(200);
    expect(first.body.outcome).toBe("paid");
    const verifyCalls = gateway.verifyCalls;
    const second = await send();
    expect(second.body.duplicate).toBe(true);
    expect(gateway.verifyCalls).toBe(verifyCalls);
    const fresh = await orderOf(order.id);
    expect(fresh.status).toBe("PAID");
    expect((await db.product.findUniqueOrThrow({ where: { id: fresh.items[0]!.productId } })).salesCount).toBe(1);
  });

  it("accepts the chapa-signature header (HMAC of the secret)", async () => {
    const { txRef } = await pendingPayment();
    gateway.settle(txRef, { status: "success" });
    const body = JSON.stringify({ event: "charge.success", tx_ref: txRef });
    const res = await api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json")
      .set("chapa-signature", signWebhook("test-webhook-secret")).send(body);
    expect(res.body.outcome).toBe("paid");
  });

  it("a correctly signed but false 'success' claim is overruled by verification", async () => {
    const { order, txRef } = await pendingPayment();
    // Chapa's verify endpoint still says not paid.
    const body = JSON.stringify({ event: "charge.success", tx_ref: txRef, status: "success" });
    const res = await api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json").set("x-chapa-signature", signWebhook(body)).send(body);
    expect(res.body.outcome).toBe("pending");
    expect((await orderOf(order.id)).status).toBe("PENDING_PAYMENT");
  });

  it("asks Chapa to retry (503) when verification is temporarily impossible, then processes the retry", async () => {
    const { order, txRef } = await pendingPayment();
    gateway.settle(txRef, { status: "success" });
    const body = JSON.stringify({ event: "charge.success", tx_ref: txRef });
    const send = () => api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json").set("x-chapa-signature", signWebhook(body)).send(body);
    gateway.failVerify = true;
    expect((await send()).status).toBe(503);
    gateway.failVerify = false;
    expect((await send()).body.outcome).toBe("paid");
    expect((await orderOf(order.id)).status).toBe("PAID");
  });

  it("ignores unknown references", async () => {
    const body = JSON.stringify({ event: "payout.success", tx_ref: "someone-else" });
    const res = await api().post("/api/v1/payments/chapa/webhook").set("Content-Type", "application/json").set("x-chapa-signature", signWebhook(body)).send(body);
    expect(res.body.ignored).toBe(true);
  });

  it("the callback URL only triggers verification", async () => {
    const { order, txRef } = await pendingPayment();
    await api().get("/api/v1/payments/chapa/callback").query({ trx_ref: txRef, status: "success" }).expect(200);
    expect((await orderOf(order.id)).status).toBe("PENDING_PAYMENT");
    gateway.settle(txRef, { status: "success" });
    await api().get("/api/v1/payments/chapa/callback").query({ trx_ref: txRef, status: "success" }).expect(200);
    expect((await orderOf(order.id)).status).toBe("PAID");
  });
});

describe("cancellation & expiry", () => {
  it("buyers can cancel unpaid orders, releasing stock", async () => {
    const product = await createProduct(seller, categoryId, { stock: 5 });
    const order = await checkoutWith(buyer, product.id, 2);
    expect(await stockOf(product.id)).toBe(3);
    const res = await api().post(`/api/v1/orders/${order.id}/cancel`).set(auth(buyer)).send({ reason: "Changed my mind" });
    expect(res.body.data.status).toBe("CANCELLED");
    expect(await stockOf(product.id)).toBe(5);
  });

  it("paid orders cannot be cancelled by the buyer", async () => {
    const { order } = await paidOrder();
    expect((await api().post(`/api/v1/orders/${order.id}/cancel`).set(auth(buyer)).send({})).body.error.code).toBe("ORDER_NOT_CANCELLABLE");
  });

  it("expires overdue unpaid orders via the protected cron endpoint", async () => {
    const product = await createProduct(seller, categoryId, { stock: 5 });
    const order = await checkoutWith(buyer, product.id, 2);
    await db.order.update({ where: { id: order.id }, data: { paymentDueAt: new Date(Date.now() - 1000) } });
    expect((await api().post("/api/v1/internal/cron/expire-orders")).status).toBe(401);
    const res = await api().post("/api/v1/internal/cron/expire-orders").set("Authorization", "Bearer test-cron-secret");
    expect(res.body.data.expired).toBe(1);
    expect((await orderOf(order.id)).status).toBe("CANCELLED");
    expect(await stockOf(product.id)).toBe(5);
  });

  it("does not expire an order whose payment succeeded but whose webhook was delayed", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    gateway.settle(gateway.lastTxRef(), { status: "success" });
    await db.order.update({ where: { id: order.id }, data: { paymentDueAt: new Date(Date.now() - 1000) } });
    await api().post("/api/v1/internal/cron/expire-orders").set("Authorization", "Bearer test-cron-secret").expect(200);
    expect((await orderOf(order.id)).status).toBe("PAID");
  });

  it("verifies pending payments before a buyer cancels, so a just-paid order is not cancelled", async () => {
    const product = await createProduct(seller, categoryId, { stock: 5 });
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    gateway.settle(gateway.lastTxRef(), { status: "success" }); // paid on Chapa, webhook not delivered yet
    const res = await api().post(`/api/v1/orders/${order.id}/cancel`).set(auth(buyer)).send({});
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ORDER_NOT_CANCELLABLE");
    expect((await orderOf(order.id)).status).toBe("PAID");
    expect(await stockOf(product.id)).toBe(4);
  });

  it("does not cancel when the payment provider cannot be reached", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    gateway.failVerify = true;
    const res = await api().post(`/api/v1/orders/${order.id}/cancel`).set(auth(buyer)).send({});
    gateway.failVerify = false;
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect((await orderOf(order.id)).status).toBe("PENDING_PAYMENT");
  });

  it("flags payments that arrive after cancellation for refund", async () => {
    const product = await createProduct(seller, categoryId);
    const order = await checkoutWith(buyer, product.id);
    await api().post("/api/v1/payments/initialize").set(auth(buyer)).send({ orderId: order.id });
    const txRef = gateway.lastTxRef();
    await api().post(`/api/v1/orders/${order.id}/cancel`).set(auth(buyer)).send({});
    gateway.settle(txRef, { status: "success" });
    const res = await api().get(`/api/v1/payments/verify/${txRef}`).set(auth(buyer));
    expect(res.body.data.outcome).toBe("requires_refund");
    const payment = await db.payment.findUniqueOrThrow({ where: { txRef } });
    expect(payment).toMatchObject({ status: "SUCCESS", requiresRefund: true });
    const flagged = await api().get("/api/v1/admin/payments?status=REQUIRES_REFUND").set(auth(admin));
    expect(flagged.body.data.items).toHaveLength(1);
  });
});

describe("fulfilment, delivery, reviews and refunds", () => {
  it("sellers only see paid orders and cannot ship unpaid ones", async () => {
    const product = await createProduct(seller, categoryId);
    const unpaid = await checkoutWith(buyer, product.id);
    expect((await api().get("/api/v1/seller/orders").set(auth(seller))).body.data).toHaveLength(0);
    const item = (await orderOf(unpaid.id)).items[0]!;
    const res = await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(seller)).send({ status: "SHIPPED" });
    expect(res.body.error.code).toBe("ORDER_NOT_ACTIONABLE");
  });

  it("walks an order through processing → shipped → delivered, then allows one review", async () => {
    const { order } = await paidOrder();
    const item = order.items[0]!;
    const list = await api().get("/api/v1/seller/orders").set(auth(seller));
    expect(list.body.data[0].shipping.phone).toBe("0911223344");

    const otherSeller = await createSeller(admin);
    expect((await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(otherSeller)).send({ status: "PROCESSING" })).status).toBe(404);

    let r = await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(seller)).send({ status: "PROCESSING" });
    expect(r.body.data.orderStatus).toBe("PROCESSING");
    // DELIVERED is not reachable directly from PROCESSING.
    r = await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(seller)).send({ status: "DELIVERED" });
    expect(r.body.error.code).toBe("INVALID_TRANSITION");
    r = await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(seller)).send({ status: "SHIPPED", trackingNote: "Courier: Zemen Express" });
    expect(r.body.data.orderStatus).toBe("SHIPPED");

    // Reviews require delivery.
    expect((await api().post("/api/v1/reviews").set(auth(buyer)).send({ orderItemId: item.id, rating: 5 })).body.error.code).toBe("NOT_DELIVERED");
    const delivered = await api().post(`/api/v1/orders/${order.id}/confirm-delivery`).set(auth(buyer));
    expect(delivered.body.data.status).toBe("DELIVERED");

    const review = await api().post("/api/v1/reviews").set(auth(buyer)).send({ orderItemId: item.id, rating: 4, comment: "Great quality" });
    expect(review.status).toBe(201);
    expect((await api().post("/api/v1/reviews").set(auth(buyer)).send({ orderItemId: item.id, rating: 1 })).status).toBe(409);
    const product = await db.product.findUniqueOrThrow({ where: { id: item.productId } });
    expect(product).toMatchObject({ ratingAverage: 4, ratingCount: 1 });

    const dash = await api().get("/api/v1/seller/dashboard").set(auth(seller));
    expect(dash.body.data).toMatchObject({ revenueCents: item.lineTotalCents, unitsSold: 1, orderCount: 1 });
    expect(dash.body.data.salesLast30Days).toHaveLength(30);
  });

  it("seller cancelling a paid item restocks it and flags a refund; admin refunds via Chapa", async () => {
    const { order, product, txRef } = await paidOrder(2);
    const before = await stockOf(product.id);
    const item = order.items[0]!;
    const r = await api().patch(`/api/v1/seller/order-items/${item.id}`).set(auth(seller)).send({ status: "CANCELLED" });
    expect(r.body.data.orderStatus).toBe("CANCELLED");
    expect(await stockOf(product.id)).toBe(before + 2);
    const payment = await db.payment.findUniqueOrThrow({ where: { txRef } });
    expect(payment.requiresRefund).toBe(true);

    // Non-admins cannot refund.
    expect((await api().post(`/api/v1/admin/payments/${payment.id}/refund`).set(auth(seller)).send({})).status).toBe(403);
    const refund = await api().post(`/api/v1/admin/payments/${payment.id}/refund`).set(auth(admin)).send({ reason: "Out of stock" });
    expect(refund.status).toBe(200);
    expect(refund.body.data).toMatchObject({ status: "REFUNDED", refundedCents: payment.amountCents, requiresRefund: false });
    expect(gateway.refunds).toEqual([{ txRef, amountCents: undefined }]);
    expect((await orderOf(order.id)).status).toBe("REFUNDED");
    // A second full refund is impossible.
    expect((await api().post(`/api/v1/admin/payments/${payment.id}/refund`).set(auth(admin)).send({})).body.error.code).toBe("NOT_REFUNDABLE");
  });

  it("supports partial refunds bounded by the remaining amount", async () => {
    const { txRef } = await paidOrder(1, 3000);
    const payment = await db.payment.findUniqueOrThrow({ where: { txRef } });
    const tooMuch = await api().post(`/api/v1/admin/payments/${payment.id}/refund`).set(auth(admin)).send({ amount: 999999 });
    expect(tooMuch.body.error.code).toBe("INVALID_REFUND_AMOUNT");
    const partial = await api().post(`/api/v1/admin/payments/${payment.id}/refund`).set(auth(admin)).send({ amount: 500 });
    expect(partial.body.data).toMatchObject({ status: "SUCCESS", refundedCents: 50000 });
    expect(gateway.refunds.at(-1)).toEqual({ txRef, amountCents: 50000 });
  });
});

describe("admin reporting", () => {
  it("summarises the marketplace", async () => {
    await paidOrder(1, 1500);
    const stats = await api().get("/api/v1/admin/stats").set(auth(admin));
    expect(stats.body.data).toMatchObject({ paidOrders: 1, activeProducts: 1 });
    const report = await api().get("/api/v1/admin/reports/sales").set(auth(admin));
    expect(report.body.data.bySeller[0].units).toBe(1);
    const audit = await api().get("/api/v1/admin/audit-logs").set(auth(admin));
    expect(audit.body.data.some((a: { action: string }) => a.action === "SELLER_APPROVED")).toBe(true);
  });

  it("updates platform settings used at checkout", async () => {
    await api().put("/api/v1/admin/settings").set(auth(admin)).send({ deliveryFee: 99, freeDeliveryThreshold: 100000 }).expect(200);
    const product = await createProduct(seller, categoryId, { price: 100 });
    const order = await checkoutWith(buyer, product.id);
    expect(order.deliveryFeeCents).toBe(9900);
    const pub = await api().get("/api/v1/settings/public");
    expect(pub.body.data.deliveryFeeCents).toBe(9900);
  });
});
