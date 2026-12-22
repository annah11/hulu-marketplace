import { createHash, randomBytes } from "node:crypto";
import { db, Prisma, type PaymentEventSource } from "@mnalesh/database";
import { env } from "../../config/env";
import { getServices } from "../../container";
import { conflict, forbidden, notFound, unprocessable } from "../../common/errors";
import { logger } from "../../common/logger";
import { toChapaPhone, type VerifyResult } from "../../integrations/chapa/chapa.client";
import { cancelUnpaidOrder, releaseStock } from "../orders/orders.service";

/** Unique, Chapa-safe transaction reference (letters, digits, dashes; well under 50 chars). */
export function newTxRef(orderNumber: string): string {
  return `MNL-${orderNumber}-${randomBytes(4).toString("hex")}`;
}

const json = (value: unknown): Prisma.InputJsonValue => (value ?? {}) as Prisma.InputJsonValue;

async function logEvent(data: {
  paymentId?: string | null;
  txRef?: string | null;
  source: PaymentEventSource;
  eventType?: string;
  signatureValid?: boolean;
  payload: unknown;
  outcome: string;
  dedupeKey?: string;
}) {
  return db.paymentEvent.create({ data: { ...data, payload: json(data.payload) } });
}

/** Safe subset of a payment returned to buyers. */
function publicPayment(p: { txRef: string; status: string; amountCents: number; currency: string; checkoutUrl: string | null }) {
  return { txRef: p.txRef, status: p.status, amountCents: p.amountCents, currency: p.currency, checkoutUrl: p.checkoutUrl };
}

// ─── Initialization ─────────────────────────────────────────────────────────

/**
 * Start (or restart) payment for an unpaid order. The amount is the order total from the database.
 * Earlier pending attempts are re-verified first, so a buyer who already paid is never charged twice.
 */
export async function initializePayment(userId: string, orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { buyer: true } });
  if (!order) throw notFound("Order");
  if (order.buyerId !== userId) throw forbidden("This is not your order");
  if (order.status !== "PENDING_PAYMENT") throw unprocessable(`This order is already ${order.status.toLowerCase().replace("_", " ")}`, "ORDER_NOT_PAYABLE");
  if (order.paymentDueAt && order.paymentDueAt < new Date()) {
    await cancelUnpaidOrder(order.id, "Payment not completed in time", null);
    throw unprocessable("This order expired before payment. Please place it again.", "ORDER_EXPIRED");
  }

  const { payments } = getServices();
  const previous = await db.payment.findMany({ where: { orderId, status: "PENDING" } });
  for (const p of previous) {
    const result = await processVerification(p.txRef, "VERIFY");
    if (result.paymentStatus === "SUCCESS") return { alreadyPaid: true, ...result };
  }
  // Superseded attempts: Chapa tx_refs are single-use, so a retry needs a new reference.
  await db.payment.updateMany({
    where: { orderId, status: "PENDING" },
    data: { status: "CANCELLED", failureReason: "Superseded by a new payment attempt" },
  });

  const txRef = newTxRef(order.orderNumber);
  const payment = await db.payment.create({
    data: { orderId, txRef, amountCents: order.totalCents, currency: order.currency, status: "PENDING" },
  });
  const [firstName, ...rest] = order.buyer.name.trim().split(/\s+/);
  try {
    const { checkoutUrl, raw } = await payments.initialize({
      txRef,
      amountCents: order.totalCents,
      currency: "ETB",
      email: order.buyer.email,
      firstName: firstName || "Customer",
      lastName: rest.join(" ") || firstName || "Customer",
      phoneNumber: toChapaPhone(order.shippingPhone) ?? toChapaPhone(order.buyer.phone),
      callbackUrl: `${env.API_PUBLIC_URL}/api/v1/payments/chapa/callback`,
      returnUrl: `${env.WEB_APP_URL}/checkout/result?tx_ref=${encodeURIComponent(txRef)}&order=${order.id}`,
      description: `Payment for order ${order.orderNumber}`,
    });
    const updated = await db.payment.update({ where: { id: payment.id }, data: { checkoutUrl } });
    await logEvent({ paymentId: payment.id, txRef, source: "INITIALIZE", payload: raw, outcome: "initialized" });
    return { alreadyPaid: false, orderId, payment: publicPayment(updated) };
  } catch (err) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: "Initialization rejected by provider" } });
    await logEvent({ paymentId: payment.id, txRef, source: "INITIALIZE", payload: { error: String(err) }, outcome: "initialize_failed" });
    throw err;
  }
}

// ─── Verification (single source of truth) ──────────────────────────────────

export type VerificationOutcome = {
  txRef: string;
  orderId: string;
  paymentStatus: string;
  orderStatus: string;
  outcome: string;
};

function mismatch(payment: { txRef: string; amountCents: number; currency: string }, r: VerifyResult): string | null {
  if (r.txRef && r.txRef !== payment.txRef) return `Reference mismatch (provider returned ${r.txRef})`;
  if (r.currency && r.currency !== payment.currency) return `Currency mismatch (expected ${payment.currency}, got ${r.currency})`;
  if (r.amountCents === null || r.amountCents !== payment.amountCents) {
    return `Amount mismatch (expected ${payment.amountCents}, got ${r.amountCents ?? "none"})`;
  }
  return null;
}

/**
 * Ask Chapa for the authoritative state of a transaction and apply it. Idempotent: every caller —
 * webhook, callback, buyer return page, expiry job — goes through here, and repeating it is harmless.
 *
 * An order is marked PAID only when Chapa reports `success` AND the reference, currency and amount
 * match what we stored at initialization. A redirect or an unverified webhook never marks it paid.
 */
export async function processVerification(txRef: string, source: PaymentEventSource): Promise<VerificationOutcome> {
  const payment = await db.payment.findUnique({ where: { txRef }, include: { order: true } });
  if (!payment) throw notFound("Payment");
  const done = (outcome: string, paymentStatus = payment.status, orderStatus = payment.order.status): VerificationOutcome => ({
    txRef, orderId: payment.orderId, paymentStatus, orderStatus, outcome,
  });
  if (payment.status === "SUCCESS" || payment.status === "REFUNDED") return done("already_processed");

  const result = await getServices().payments.verify(txRef);
  await logEvent({ paymentId: payment.id, txRef, source, eventType: `verify:${result.status}`, payload: result.raw, outcome: result.status });

  if (result.status === "failed") {
    await db.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED", failureReason: "Payment failed or was cancelled at Chapa" } });
    return done("failed", "FAILED");
  }
  if (result.status !== "success") return done("pending");

  const problem = mismatch(payment, result);
  if (problem) {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: problem, requiresRefund: true } });
    await logEvent({ paymentId: payment.id, txRef, source, eventType: "verification_mismatch", payload: { problem }, outcome: "rejected" });
    logger.error({ txRef, problem }, "Payment verification mismatch — order NOT marked paid");
    return done("mismatch", "FAILED");
  }

  return db.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: { notIn: ["SUCCESS", "REFUNDED"] } },
      data: { status: "SUCCESS", verifiedAt: new Date(), providerReference: result.reference, method: result.method, failureReason: null },
    });
    if (claimed.count === 0) return done("already_processed", "SUCCESS");

    const paid = await tx.order.updateMany({
      where: { id: payment.orderId, status: "PENDING_PAYMENT" },
      data: { status: "PAID", paidAt: new Date(), paymentDueAt: null },
    });
    if (paid.count === 0) {
      // Money arrived for an order that was already cancelled/expired or paid by another attempt.
      const reason = `Paid while order was ${payment.order.status}; refund required`;
      await tx.payment.update({ where: { id: payment.id }, data: { requiresRefund: true, failureReason: reason } });
      await tx.auditLog.create({ data: { action: "PAYMENT_REQUIRES_REFUND", entityType: "Payment", entityId: payment.id, metadata: { txRef, reason } } });
      logger.warn({ txRef, orderStatus: payment.order.status }, "Payment succeeded for a non-payable order; flagged for refund");
      return done("requires_refund", "SUCCESS");
    }
    const items = await tx.orderItem.findMany({ where: { orderId: payment.orderId } });
    for (const item of items) {
      await tx.product.update({ where: { id: item.productId }, data: { salesCount: { increment: item.quantity } } });
    }
    return done("paid", "SUCCESS", "PAID");
  });
}

// ─── Webhook & callback ─────────────────────────────────────────────────────

export type WebhookResult = { status: number; body: Record<string, unknown> };

/**
 * Chapa webhook. Steps: signature check → de-duplicate the delivery → re-verify with Chapa → apply.
 * Returns 5xx only for transient failures, so Chapa retries (it retries until it gets 200).
 */
export async function handleWebhook(rawBody: Buffer | undefined, body: unknown, signatureValid: boolean | null): Promise<WebhookResult> {
  const payload = (body ?? {}) as Record<string, unknown>;
  const txRef = String(payload.tx_ref ?? payload.trx_ref ?? "") || null;
  const eventType = typeof payload.event === "string" ? payload.event : undefined;

  if (signatureValid === false) {
    await logEvent({ txRef, source: "WEBHOOK", eventType, signatureValid: false, payload, outcome: "rejected_signature" });
    // Not linked to a payment (anyone can post here), so surface it in the logs for operators.
    logger.warn({ txRef }, "Rejected Chapa webhook: invalid signature");
    return { status: 401, body: { received: false, error: "Invalid signature" } };
  }

  const dedupeKey = createHash("sha256").update(rawBody ?? Buffer.from(JSON.stringify(payload))).digest("hex");
  let event;
  try {
    event = await logEvent({ txRef, source: "WEBHOOK", eventType, signatureValid: signatureValid ?? undefined, payload, outcome: "received", dedupeKey });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await db.paymentEvent.findUnique({ where: { dedupeKey } });
      if (existing && existing.outcome !== "received" && existing.outcome !== "error") {
        return { status: 200, body: { received: true, duplicate: true } };
      }
      event = existing;
    } else {
      throw err;
    }
  }

  if (!txRef) {
    await db.paymentEvent.update({ where: { id: event!.id }, data: { outcome: "ignored_no_reference" } });
    return { status: 200, body: { received: true, ignored: true } };
  }
  const known = await db.payment.findUnique({ where: { txRef }, select: { id: true } });
  if (!known) {
    // Payout/transfer events or references from another integration: acknowledge and ignore.
    await db.paymentEvent.update({ where: { id: event!.id }, data: { outcome: "ignored_unknown_reference" } });
    return { status: 200, body: { received: true, ignored: true } };
  }

  try {
    const result = await processVerification(txRef, "WEBHOOK");
    await db.paymentEvent.update({ where: { id: event!.id }, data: { outcome: result.outcome, paymentId: known.id } });
    return { status: 200, body: { received: true, outcome: result.outcome } };
  } catch (err) {
    logger.error({ err, txRef }, "Webhook processing failed; Chapa will retry");
    await db.paymentEvent.update({ where: { id: event!.id }, data: { outcome: "error" } });
    return { status: 503, body: { received: false } };
  }
}

/** callback_url hit: never trusted by itself — it only triggers a server-side verification. */
export async function handleCallback(txRef: string | undefined, payload: unknown) {
  if (!txRef) return { received: true };
  const known = await db.payment.findUnique({ where: { txRef }, select: { id: true } });
  await logEvent({ paymentId: known?.id, txRef, source: "CALLBACK", payload, outcome: known ? "received" : "ignored_unknown_reference" });
  if (!known) return { received: true };
  const result = await processVerification(txRef, "CALLBACK");
  return { received: true, outcome: result.outcome };
}

/** Return page: buyer (or admin) asks for the current, verified state. */
export async function verifyForUser(txRef: string, user: { id: string; role: string }) {
  const payment = await db.payment.findUnique({ where: { txRef }, include: { order: { select: { buyerId: true } } } });
  if (!payment) throw notFound("Payment");
  if (payment.order.buyerId !== user.id && user.role !== "ADMIN") throw forbidden();
  return processVerification(txRef, "VERIFY");
}

// ─── Refunds (admin) ────────────────────────────────────────────────────────

/**
 * Refund through Chapa. Defaults to everything not yet refunded. A full refund also cancels the
 * unshipped items and returns their stock.
 */
export async function refundPayment(paymentId: string, actorId: string, opts: { reason?: string; amountCents?: number }) {
  const payment = await db.payment.findUnique({ where: { id: paymentId }, include: { order: { include: { items: true } } } });
  if (!payment) throw notFound("Payment");
  if (payment.status !== "SUCCESS") throw unprocessable("Only successful payments can be refunded", "NOT_REFUNDABLE");
  const remaining = payment.amountCents - payment.refundedCents;
  const amount = opts.amountCents ?? remaining;
  if (amount <= 0 || amount > remaining) throw unprocessable(`Refund must be between 0.01 and ${(remaining / 100).toFixed(2)} ETB`, "INVALID_REFUND_AMOUNT");

  // Claim the refund amount before calling the provider, so concurrent refunds cannot over-refund.
  const claimed = await db.payment.updateMany({
    where: { id: paymentId, status: "SUCCESS", refundedCents: payment.refundedCents },
    data: { refundedCents: { increment: amount } },
  });
  if (claimed.count === 0) throw conflict("This payment was changed by someone else. Refresh and try again.");

  const reference = `MNL-RF-${randomBytes(6).toString("hex")}`;
  try {
    const { raw } = await getServices().payments.refund(payment.txRef, {
      reason: opts.reason,
      reference,
      ...(amount < payment.amountCents ? { amountCents: amount } : {}),
    });
    await logEvent({ paymentId, txRef: payment.txRef, source: "REFUND", payload: raw, outcome: "refund_initiated" });
  } catch (err) {
    await db.payment.update({ where: { id: paymentId }, data: { refundedCents: { decrement: amount } } });
    await logEvent({ paymentId, txRef: payment.txRef, source: "REFUND", payload: { error: String(err) }, outcome: "refund_failed" });
    throw err;
  }

  const fullyRefunded = payment.refundedCents + amount >= payment.amountCents;
  await db.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        refundReference: reference,
        refundedAt: new Date(),
        requiresRefund: false,
        ...(fullyRefunded ? { status: "REFUNDED" } : {}),
      },
    });
    if (fullyRefunded) {
      const open = payment.order.items.filter((i) => i.fulfillmentStatus === "PENDING" || i.fulfillmentStatus === "PROCESSING");
      if (open.length) {
        await tx.orderItem.updateMany({ where: { id: { in: open.map((i) => i.id) } }, data: { fulfillmentStatus: "CANCELLED" } });
        await releaseStock(tx, open, actorId, payment.orderId);
      }
      // A payment that was received for an already-cancelled order does not change that order.
      if (["PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"].includes(payment.order.status) && payment.order.paidAt) {
        await tx.order.update({ where: { id: payment.orderId }, data: { status: "REFUNDED" } });
      }
    }
    await tx.auditLog.create({
      data: { actorId, action: "PAYMENT_REFUNDED", entityType: "Payment", entityId: paymentId, metadata: { amountCents: amount, reference, reason: opts.reason ?? null } },
    });
  });
  return db.payment.findUniqueOrThrow({ where: { id: paymentId } });
}
