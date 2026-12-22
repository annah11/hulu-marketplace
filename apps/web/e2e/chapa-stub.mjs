/**
 * TEST-ONLY stand-in for the Chapa API, used by the Playwright suite via CHAPA_BASE_URL.
 * It is never used in development or production — those talk to https://api.chapa.co/v1.
 *
 * Implements the three calls the API makes (initialize, verify, refund) with Chapa's documented
 * request/response shapes, plus a hosted "checkout" page with Pay / Cancel buttons. Paying sends a
 * webhook signed exactly like Chapa (x-chapa-signature = HMAC-SHA256(secret, raw body)) and then
 * redirects to return_url — the API still has to verify the transaction before marking it paid.
 */
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.CHAPA_STUB_PORT ?? 4400);
const WEBHOOK_URL = process.env.CHAPA_STUB_WEBHOOK_URL ?? "http://localhost:4100/api/v1/payments/chapa/webhook";
const WEBHOOK_SECRET = process.env.CHAPA_WEBHOOK_SECRET ?? "";
const transactions = new Map();

const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function sendWebhook(tx, status) {
  const body = JSON.stringify({
    event: status === "success" ? "charge.success" : "charge.failed/cancelled",
    tx_ref: tx.tx_ref,
    reference: tx.reference,
    status,
    amount: tx.amount,
    currency: tx.currency,
    payment_method: "test",
  });
  const signature = createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
  try {
    await fetch(WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json", "x-chapa-signature": signature }, body });
  } catch (err) {
    console.error("[chapa-stub] webhook failed", err);
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const auth = req.headers.authorization ?? "";

  if (url.pathname === "/health") return json(res, 200, { ok: true });

  if (req.method === "POST" && url.pathname === "/transaction/initialize") {
    if (!auth.startsWith("Bearer ")) return json(res, 401, { status: "failed", message: "Invalid API Key" });
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!body.tx_ref || !body.amount || transactions.has(body.tx_ref)) {
      return json(res, 400, { status: "failed", message: "Transaction reference has been used before" });
    }
    transactions.set(body.tx_ref, { ...body, status: "pending", reference: `APstub${Date.now()}` });
    return json(res, 200, {
      message: "Hosted Link",
      status: "success",
      data: { checkout_url: `http://localhost:${PORT}/checkout/${encodeURIComponent(body.tx_ref)}` },
    });
  }

  const verify = url.pathname.match(/^\/transaction\/verify\/(.+)$/);
  if (req.method === "GET" && verify) {
    const tx = transactions.get(decodeURIComponent(verify[1]));
    if (!tx) return json(res, 404, { message: "Invalid transaction or Transaction not found", status: "failed", data: null });
    return json(res, 200, {
      message: "Payment details",
      status: "success",
      data: { tx_ref: tx.tx_ref, reference: tx.reference, status: tx.status, amount: tx.amount, currency: tx.currency, method: "test", email: tx.email },
    });
  }

  const refund = url.pathname.match(/^\/refund\/(.+)$/);
  if (req.method === "POST" && refund) {
    const tx = transactions.get(decodeURIComponent(refund[1]));
    if (!tx || tx.status !== "success") return json(res, 400, { status: "failed", message: "Transaction not refundable" });
    return json(res, 200, { status: "success", message: "Refund initiated", data: {} });
  }

  const checkout = url.pathname.match(/^\/checkout\/([^/]+)(\/(pay|cancel))?$/);
  if (checkout) {
    const tx = transactions.get(decodeURIComponent(checkout[1]));
    if (!tx) return json(res, 404, { message: "Unknown checkout" });
    if (checkout[3]) {
      tx.status = checkout[3] === "pay" ? "success" : "failed";
      await sendWebhook(tx, tx.status);
      res.writeHead(302, { Location: tx.return_url });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><html><head><title>Chapa test checkout</title></head><body style="font-family:sans-serif;padding:40px">
      <h1>Chapa test checkout</h1><p>Amount: <strong>${escape(tx.amount)} ${escape(tx.currency)}</strong></p><p>Reference: ${escape(tx.tx_ref)}</p>
      <a id="pay" href="/checkout/${encodeURIComponent(tx.tx_ref)}/pay">Pay now</a> &nbsp; <a id="cancel" href="/checkout/${encodeURIComponent(tx.tx_ref)}/cancel">Cancel payment</a>
      </body></html>`);
  }

  json(res, 404, { message: "Not found" });
}).listen(PORT, () => console.log(`[chapa-stub] listening on ${PORT}`));
