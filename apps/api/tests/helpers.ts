import { createHmac } from "node:crypto";
import request from "supertest";
import { db } from "@mnalesh/database";
import { createApp } from "../src/app";
import { overrideServices } from "../src/container";
import type { InitializeInput, PaymentGateway, VerifyResult } from "../src/integrations/chapa/chapa.client";

if (!/_test\b|test/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Integration tests must run against a test database (set TEST_DATABASE_URL). Refusing to touch DATABASE_URL.");
}

/**
 * Controllable stand-in for Chapa. `settle()` sets what the verify endpoint will report, so tests
 * can simulate success, failure, tampered amounts and webhook spoofing.
 */
export class FakeGateway implements PaymentGateway {
  readonly configured = true;
  initialized: InitializeInput[] = [];
  refunds: { txRef: string; amountCents?: number }[] = [];
  private state = new Map<string, Partial<VerifyResult>>();
  verifyCalls = 0;
  failVerify = false;

  async initialize(input: InitializeInput) {
    this.initialized.push(input);
    return { checkoutUrl: `https://checkout.chapa.test/pay/${input.txRef}`, raw: { status: "success" } };
  }
  settle(txRef: string, result: Partial<VerifyResult>) {
    this.state.set(txRef, result);
  }
  async verify(txRef: string): Promise<VerifyResult> {
    this.verifyCalls += 1;
    if (this.failVerify) throw new Error("Chapa unreachable");
    const init = this.initialized.find((i) => i.txRef === txRef);
    const s = this.state.get(txRef);
    if (!s) return { found: false, status: "pending", amountCents: null, currency: null, txRef, reference: null, method: null, raw: {} };
    return {
      found: true,
      status: "success",
      amountCents: init?.amountCents ?? null,
      currency: "ETB",
      txRef,
      reference: `CH-${txRef.slice(-6)}`,
      method: "telebirr",
      raw: { status: "success" },
      ...s,
    };
  }
  async refund(txRef: string, opts: { amountCents?: number }) {
    this.refunds.push({ txRef, amountCents: opts.amountCents });
    return { raw: { status: "success" } };
  }
  lastTxRef(): string {
    const last = this.initialized.at(-1);
    if (!last) throw new Error("No payment initialized");
    return last.txRef;
  }
}

export const app = createApp();
export const api = () => request(app);
export const gateway = new FakeGateway();
overrideServices({ payments: gateway });

const TABLES = [
  "PaymentEvent", "Payment", "Review", "OrderItem", "Order", "CartItem", "Cart", "WishlistItem", "StockMovement",
  "ProductImage", "Product", "Category", "SellerProfile", "Address", "RefreshToken", "AuditLog", "SearchSynonym",
  "PlatformSetting", "User",
];

export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
  gateway.initialized = [];
  gateway.refunds = [];
  gateway.verifyCalls = 0;
  gateway.failVerify = false;
}

let counter = 0;
export const PASSWORD = "Passw0rd!secure";

export type TestUser = { id: string; email: string; token: string; refreshToken: string };

export async function registerUser(name = "Test Buyer"): Promise<TestUser> {
  counter += 1;
  const email = `user${counter}-${Date.now()}@test.mnalesh`;
  const res = await api().post("/api/v1/auth/register").send({ name, email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.data.user.id, email, token: res.body.data.accessToken, refreshToken: res.body.data.refreshToken };
}

/** Log in again (needed after a role change so the token reflects it — although roles are re-read per request). */
export async function login(email: string, password = PASSWORD) {
  const res = await api().post("/api/v1/auth/login").send({ email, password });
  return res.body.data as { accessToken: string; refreshToken: string };
}

export async function createAdmin(): Promise<TestUser> {
  const user = await registerUser("Test Admin");
  await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  return user;
}

export const auth = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });

export async function createCategory(slug = `cat-${++counter}`, extra: Record<string, unknown> = {}) {
  return db.category.create({ data: { slug, nameEn: `Category ${slug}`, nameAm: "ምድብ", aliases: [], ...extra } });
}

/** A user with an APPROVED shop, going through the real apply → approve flow. */
export async function createSeller(admin: TestUser, shopName = `Shop ${++counter}`): Promise<TestUser & { sellerId: string }> {
  const user = await registerUser("Test Seller");
  const applied = await api().post("/api/v1/seller/apply").set(auth(user)).send({ shopName, phone: "0911000000", city: "Addis Ababa" });
  if (applied.status !== 201) throw new Error(`apply failed ${JSON.stringify(applied.body)}`);
  const approved = await api().patch(`/api/v1/admin/sellers/${applied.body.data.id}`).set(auth(admin)).send({ status: "APPROVED" });
  if (approved.status !== 200) throw new Error(`approve failed ${JSON.stringify(approved.body)}`);
  return { ...user, sellerId: applied.body.data.id };
}

export async function createProduct(
  seller: TestUser,
  categoryId: string,
  fields: Record<string, string | number> = {},
) {
  const req = api().post("/api/v1/seller/products").set(auth(seller));
  const data = { name: "Test Product", description: "A detailed product description.", price: 100, stock: 10, categoryId, ...fields };
  for (const [k, v] of Object.entries(data)) req.field(k, String(v));
  const res = await req;
  if (res.status !== 201) throw new Error(`create product failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; slug: string; stock: number; priceCents: number };
}

/** Smallest valid PNG (1×1). */
export const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
  "hex",
);

export function signWebhook(body: string, secret = "test-webhook-secret") {
  return createHmac("sha256", secret).update(body).digest("hex");
}

/** Buyer adds a product to the cart and checks out with an inline address. */
export async function checkoutWith(buyer: TestUser, productId: string, quantity = 1) {
  const add = await api().post("/api/v1/cart/items").set(auth(buyer)).send({ productId, quantity });
  if (add.status !== 200) throw new Error(`add to cart failed ${JSON.stringify(add.body)}`);
  const res = await api()
    .post("/api/v1/orders/checkout")
    .set(auth(buyer))
    .send({ shipping: { fullName: "Abebe Kebede", phone: "0911223344", city: "Addis Ababa", line1: "Bole, House 12" } });
  if (res.status !== 201) throw new Error(`checkout failed ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; totalCents: number; subtotalCents: number; deliveryFeeCents: number; status: string };
}
