import { Router } from "express";
import { z } from "zod";
import { idSchema } from "@mnalesh/validators";
import { env } from "../../config/env";
import { ok, param, parseBody } from "../../common/http";
import { verifyChapaSignature } from "../../integrations/chapa/chapa.client";
import { authenticate, currentUser } from "../../middleware/auth";
import { handleCallback, handleWebhook, initializePayment, verifyForUser } from "./payments.service";

export const paymentsRouter = Router();

/** Buyer starts payment for an unpaid order; responds with Chapa's hosted checkout URL. */
paymentsRouter.post("/initialize", authenticate, async (req, res) => {
  const { orderId } = parseBody(z.object({ orderId: idSchema }), req);
  ok(res, await initializePayment(currentUser(req).id, orderId), { status: 201 });
});

/** Called by the web app's return page. Always verifies with Chapa server-side. */
paymentsRouter.get("/verify/:txRef", authenticate, async (req, res) => {
  ok(res, await verifyForUser(param(req, "txRef"), currentUser(req)));
});

/**
 * Chapa webhook (configure in Chapa Dashboard → Settings → Webhooks):
 *   POST {API_PUBLIC_URL}/api/v1/payments/chapa/webhook
 * Signature is checked when CHAPA_WEBHOOK_SECRET is configured (mandatory in production).
 */
paymentsRouter.post("/chapa/webhook", async (req, res) => {
  const signatureValid = env.CHAPA_WEBHOOK_SECRET
    ? verifyChapaSignature(env.CHAPA_WEBHOOK_SECRET, req.rawBody, req.body, req.headers)
    : null;
  const result = await handleWebhook(req.rawBody, req.body, signatureValid);
  res.status(result.status).json(result.body);
});

/** callback_url passed at initialization. Chapa may call it with GET (trx_ref, status) after payment. */
const callback = async (req: import("express").Request, res: import("express").Response) => {
  const source = { ...(req.query as Record<string, unknown>), ...((req.body as Record<string, unknown>) ?? {}) };
  const txRef = String(source.trx_ref ?? source.tx_ref ?? "") || undefined;
  res.json(await handleCallback(txRef, source));
};
paymentsRouter.get("/chapa/callback", callback);
paymentsRouter.post("/chapa/callback", callback);
