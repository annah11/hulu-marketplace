import { api } from "./api";
import type { PaymentInit } from "./types";

/**
 * Start Chapa payment for an order and leave the site for Chapa's hosted checkout.
 * Returns the result when no redirect happens (already paid).
 */
export async function startPayment(orderId: string): Promise<PaymentInit> {
  const init = await api<PaymentInit>("/payments/initialize", { body: { orderId } });
  if (!init.alreadyPaid && init.payment?.checkoutUrl) {
    window.location.assign(init.payment.checkoutUrl);
  }
  return init;
}
