import { createHmac, timingSafeEqual } from "node:crypto";
import { chapaBaseUrl, env } from "../../config/env";
import { badGateway, serviceUnavailable } from "../../common/errors";
import { logger } from "../../common/logger";

/**
 * Chapa payment gateway client — https://developer.chapa.co
 *
 *   POST /transaction/initialize      → data.checkout_url
 *   GET  /transaction/verify/:tx_ref  → data.{status, amount, currency, tx_ref, reference, method}
 *   POST /refund/:tx_ref              → refund initiation
 *
 * The rest of the API depends only on the PaymentGateway interface, so tests can supply a fake.
 */

export type InitializeInput = {
  txRef: string;
  /** Amount in ETB santim; converted to a decimal string for Chapa. */
  amountCents: number;
  currency: "ETB";
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  callbackUrl: string;
  returnUrl: string;
  description: string;
};

export type VerifyResult = {
  /** false when Chapa has no record of the transaction yet (not paid / unknown reference). */
  found: boolean;
  status: "success" | "failed" | "pending" | "unknown";
  amountCents: number | null;
  currency: string | null;
  txRef: string | null;
  reference: string | null;
  method: string | null;
  raw: unknown;
};

export interface PaymentGateway {
  readonly configured: boolean;
  initialize(input: InitializeInput): Promise<{ checkoutUrl: string; raw: unknown }>;
  verify(txRef: string): Promise<VerifyResult>;
  /** Omit amountCents for a full refund. */
  refund(txRef: string, opts: { reason?: string; reference: string; amountCents?: number }): Promise<{ raw: unknown }>;
}

/** "1,250.5" | 1250.5 → 125050 santim. */
export function parseAmountToCents(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Chapa expects local 10-digit numbers: +251911223344 → 0911223344. */
export function toChapaPhone(phone: string | null | undefined): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, "");
  if (/^251[79]\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^0[79]\d{8}$/.test(digits)) return digits;
  return undefined;
}

/** Chapa only accepts letters, numbers, spaces, dots, hyphens and underscores in customization text. */
const sanitizeCustomization = (text: string, max: number) => text.replace(/[^A-Za-z0-9 ._-]/g, " ").slice(0, max).trim();

export class ChapaClient implements PaymentGateway {
  constructor(
    private readonly secretKey: string | undefined,
    private readonly baseUrl: string,
  ) {}

  get configured(): boolean {
    return Boolean(this.secretKey);
  }

  private async request(method: "GET" | "POST", path: string, body?: unknown) {
    if (!this.secretKey) throw serviceUnavailable("Online payment is not configured on this server");
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      logger.error({ err, path }, "Chapa request failed (network)");
      throw badGateway("The payment provider could not be reached. Please try again.");
    }
    const json = (await res.json().catch(() => ({}))) as { status?: string; message?: unknown; data?: unknown };
    return { httpStatus: res.status, ok: res.ok, json };
  }

  async initialize(input: InitializeInput) {
    const { ok, httpStatus, json } = await this.request("POST", "/transaction/initialize", {
      amount: (input.amountCents / 100).toFixed(2),
      currency: input.currency,
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      ...(input.phoneNumber ? { phone_number: input.phoneNumber } : {}),
      tx_ref: input.txRef,
      callback_url: input.callbackUrl,
      return_url: input.returnUrl,
      customization: {
        title: "Mnalesh",
        description: sanitizeCustomization(input.description, 50),
      },
    });
    const checkoutUrl = (json.data as { checkout_url?: string } | undefined)?.checkout_url;
    if (!ok || json.status !== "success" || !checkoutUrl) {
      logger.warn({ httpStatus, message: json.message, txRef: input.txRef }, "Chapa initialize rejected");
      throw badGateway("The payment provider rejected the payment request. Please try again.");
    }
    return { checkoutUrl, raw: json };
  }

  async verify(txRef: string): Promise<VerifyResult> {
    const { ok, httpStatus, json } = await this.request("GET", `/transaction/verify/${encodeURIComponent(txRef)}`);
    const data = (json.data ?? null) as Record<string, unknown> | null;
    if (!ok || !data) {
      // Chapa answers 4xx with data:null for "Payment not paid yet" / unknown references.
      if (httpStatus >= 500) throw badGateway("The payment provider is unavailable. Please try again.");
      return { found: false, status: "pending", amountCents: null, currency: null, txRef, reference: null, method: null, raw: json };
    }
    const rawStatus = String(data.status ?? "").toLowerCase();
    const status: VerifyResult["status"] =
      rawStatus === "success" ? "success" : rawStatus === "failed" || rawStatus === "cancelled" ? "failed" : rawStatus === "pending" ? "pending" : "unknown";
    return {
      found: true,
      status,
      amountCents: parseAmountToCents(data.amount),
      currency: typeof data.currency === "string" ? data.currency.toUpperCase() : null,
      txRef: typeof data.tx_ref === "string" ? data.tx_ref : null,
      reference: typeof data.reference === "string" ? data.reference : null,
      method: typeof data.method === "string" ? data.method : null,
      raw: json,
    };
  }

  async refund(txRef: string, opts: { reason?: string; reference: string; amountCents?: number }) {
    const { ok, httpStatus, json } = await this.request("POST", `/refund/${encodeURIComponent(txRef)}`, {
      ...(opts.reason ? { reason: opts.reason } : {}),
      ...(opts.amountCents !== undefined ? { amount: (opts.amountCents / 100).toFixed(2) } : {}),
      reference: opts.reference,
    });
    if (!ok || json.status !== "success") {
      logger.warn({ httpStatus, message: json.message, txRef }, "Chapa refund rejected");
      throw badGateway(typeof json.message === "string" ? `Refund failed: ${json.message}` : "Refund failed");
    }
    return { raw: json };
  }
}

const hmacHex = (secret: string, data: string | Buffer) => createHmac("sha256", secret).update(data).digest("hex");

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Verify a Chapa webhook signature. Per Chapa's webhook docs:
 *  - `x-chapa-signature`: HMAC-SHA256 of the event payload, keyed with the webhook secret;
 *  - `chapa-signature`:   HMAC-SHA256 of the secret, keyed with the secret.
 * Either header matching is accepted. The payload HMAC is checked against the raw body bytes and,
 * because Chapa's sample code signs JSON.stringify(body), against the re-serialised body too.
 *
 * A valid signature alone never marks an order paid — the transaction is always re-verified with
 * Chapa's verify endpoint (amount, currency and reference must match).
 */
export function verifyChapaSignature(
  secret: string,
  rawBody: Buffer | undefined,
  parsedBody: unknown,
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const header = (name: string) => {
    const v = headers[name];
    return (Array.isArray(v) ? v[0] : v)?.trim().toLowerCase();
  };
  const payloadSig = header("x-chapa-signature");
  const secretSig = header("chapa-signature");
  if (payloadSig) {
    const candidates = [rawBody ? hmacHex(secret, rawBody) : null, hmacHex(secret, JSON.stringify(parsedBody ?? {}))];
    if (candidates.some((c) => c && safeEqualHex(c, payloadSig))) return true;
  }
  if (secretSig && safeEqualHex(hmacHex(secret, secret), secretSig)) return true;
  return false;
}

export function createPaymentGateway(): PaymentGateway {
  return new ChapaClient(env.CHAPA_SECRET_KEY, chapaBaseUrl);
}
