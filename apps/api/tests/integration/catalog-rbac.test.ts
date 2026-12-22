import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@mnalesh/database";
import {
  api, auth, createAdmin, createCategory, createProduct, createSeller, PNG_1PX, registerUser, resetDb,
} from "../helpers";

beforeEach(resetDb);

describe("role-based access control (enforced by the API)", () => {
  it("buyers cannot reach seller or admin endpoints", async () => {
    const buyer = await registerUser();
    expect((await api().get("/api/v1/admin/stats").set(auth(buyer))).status).toBe(403);
    expect((await api().get("/api/v1/admin/users").set(auth(buyer))).status).toBe(403);
    expect((await api().get("/api/v1/seller/dashboard").set(auth(buyer))).status).toBe(403);
    expect((await api().post("/api/v1/seller/products").set(auth(buyer)).send({})).status).toBe(403);
    expect((await api().get("/api/v1/admin/stats")).status).toBe(401);
  });

  it("a seller application must be approved before selling", async () => {
    const admin = await createAdmin();
    const user = await registerUser();
    const applied = await api().post("/api/v1/seller/apply").set(auth(user)).send({ shopName: "Kebede Shop", phone: "0911000000", city: "Bahir Dar" });
    expect(applied.status).toBe(201);
    expect(applied.body.data.status).toBe("PENDING");
    expect((await api().get("/api/v1/seller/dashboard").set(auth(user))).status).toBe(403);
    expect((await api().post("/api/v1/seller/apply").set(auth(user)).send({ shopName: "Again", phone: "0911000000", city: "Adama" })).status).toBe(409);

    await api().patch(`/api/v1/admin/sellers/${applied.body.data.id}`).set(auth(admin)).send({ status: "APPROVED" }).expect(200);
    const me = await api().get("/api/v1/users/me").set(auth(user));
    expect(me.body.data.role).toBe("SELLER");
    expect((await api().get("/api/v1/seller/dashboard").set(auth(user))).status).toBe(200);
  });

  it("suspending a shop blocks seller endpoints and hides its products", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const cat = await createCategory();
    const product = await createProduct(seller, cat.id);
    expect((await api().get(`/api/v1/products/${product.slug}`)).status).toBe(200);
    await api().patch(`/api/v1/admin/sellers/${seller.sellerId}`).set(auth(admin)).send({ status: "SUSPENDED" }).expect(200);
    expect((await api().get("/api/v1/seller/dashboard").set(auth(seller))).status).toBe(403);
    expect((await api().get(`/api/v1/products/${product.slug}`)).status).toBe(404);
  });

  it("sellers cannot modify each other's products", async () => {
    const admin = await createAdmin();
    const a = await createSeller(admin);
    const b = await createSeller(admin);
    const cat = await createCategory();
    const product = await createProduct(a, cat.id);
    expect((await api().patch(`/api/v1/seller/products/${product.id}`).set(auth(b)).field("name", "Hijacked")).status).toBe(404);
    expect((await api().delete(`/api/v1/seller/products/${product.id}`).set(auth(b))).status).toBe(404);
    expect((await api().patch(`/api/v1/seller/products/${product.id}/stock`).set(auth(b)).send({ quantity: 0 })).status).toBe(404);
  });

  it("an admin cannot suspend or demote themselves", async () => {
    const admin = await createAdmin();
    expect((await api().patch(`/api/v1/admin/users/${admin.id}`).set(auth(admin)).send({ status: "SUSPENDED" })).status).toBe(403);
    expect((await api().patch(`/api/v1/admin/users/${admin.id}`).set(auth(admin)).send({ role: "BUYER" })).status).toBe(403);
  });

  it("returns 404 envelopes for unknown routes and resources", async () => {
    const res = await api().get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: "ROUTE_NOT_FOUND" } });
    expect((await api().get("/api/v1/products/no-such-product")).body.error.code).toBe("NOT_FOUND");
  });
});

describe("product management", () => {
  it("creates a product with images, validates content and rejects disguised files", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const cat = await createCategory();
    const ok = await api()
      .post("/api/v1/seller/products")
      .set(auth(seller))
      .field("name", "Leather Sandals")
      .field("nameAm", "የቆዳ ጫማ")
      .field("description", "Handmade leather sandals.")
      .field("price", "1850.50")
      .field("stock", "5")
      .field("categoryId", cat.id)
      .field("keywords", "sandal, leather")
      .attach("images", PNG_1PX, { filename: "a.png", contentType: "image/png" });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ priceCents: 185050, stock: 5, keywords: ["sandal", "leather"] });
    expect(ok.body.data.images).toHaveLength(1);
    expect(ok.body.data.stockMovements[0]).toMatchObject({ reason: "INITIAL", delta: 5 });

    const disguised = await api()
      .post("/api/v1/seller/products")
      .set(auth(seller))
      .field("name", "Evil")
      .field("description", "Not really an image here.")
      .field("price", "10")
      .field("stock", "1")
      .field("categoryId", cat.id)
      .attach("images", Buffer.from("<script>alert(1)</script>"), { filename: "x.png", contentType: "image/png" });
    expect(disguised.status).toBe(415);
    expect(await db.product.count({ where: { name: "Evil" } })).toBe(0);
  });

  it("validates price, category and compare-at price", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const res = await api().post("/api/v1/seller/products").set(auth(seller)).field("name", "X").field("price", "-5");
    expect(res.status).toBe(422);
    const cat = await createCategory();
    const badCompare = await api()
      .post("/api/v1/seller/products").set(auth(seller))
      .field("name", "Item").field("description", "Valid description text").field("price", "100")
      .field("compareAtPrice", "50").field("stock", "1").field("categoryId", cat.id);
    expect(badCompare.status).toBe(422);
    const badCat = await api()
      .post("/api/v1/seller/products").set(auth(seller))
      .field("name", "Item").field("description", "Valid description text").field("price", "100")
      .field("stock", "1").field("categoryId", "nope");
    expect(badCat.body.error.code).toBe("INVALID_CATEGORY");
  });

  it("updates, adjusts stock with an audit trail, and soft-deletes", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const cat = await createCategory();
    const product = await createProduct(seller, cat.id, { stock: 10 });
    const upd = await api().patch(`/api/v1/seller/products/${product.id}`).set(auth(seller)).field("price", "250").field("status", "DRAFT");
    expect(upd.body.data).toMatchObject({ priceCents: 25000, status: "DRAFT" });
    expect((await api().get(`/api/v1/products/${product.slug}`)).status).toBe(404); // drafts are not public

    const stock = await api().patch(`/api/v1/seller/products/${product.id}/stock`).set(auth(seller)).send({ delta: -4, note: "Damaged" });
    expect(stock.body.data.stock).toBe(6);
    expect((await api().patch(`/api/v1/seller/products/${product.id}/stock`).set(auth(seller)).send({ delta: -100 })).status).toBe(422);
    const movements = await db.stockMovement.findMany({ where: { productId: product.id }, orderBy: { createdAt: "asc" } });
    expect(movements.map((m) => m.delta)).toEqual([10, -4]);

    await api().delete(`/api/v1/seller/products/${product.id}`).set(auth(seller)).expect(200);
    expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).deletedAt).not.toBeNull();
  });

  it("admin moderation hides a product from the catalogue", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const cat = await createCategory();
    const product = await createProduct(seller, cat.id, { name: "Questionable Item" });
    await api().patch(`/api/v1/admin/products/${product.id}`).set(auth(admin)).send({ action: "archive", note: "Counterfeit" }).expect(200);
    const list = await api().get("/api/v1/products");
    expect(list.body.data.map((p: { id: string }) => p.id)).not.toContain(product.id);
  });
});

describe("catalogue & multilingual search API", () => {
  it("category counts include subcategories, matching what browsing a parent returns", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const parent = await createCategory("fashion-test");
    const child = await createCategory("kemis-test", { parentId: parent.id });
    await createProduct(seller, child.id, { name: "Habesha Kemis Test" });
    await createProduct(seller, parent.id, { name: "Plain Scarf Test" });

    const cats = (await api().get("/api/v1/categories")).body.data as { slug: string; productCount: number }[];
    expect(cats.find((c) => c.slug === "fashion-test")!.productCount).toBe(2);
    expect(cats.find((c) => c.slug === "kemis-test")!.productCount).toBe(1);
    const browse = await api().get("/api/v1/products?category=fashion-test");
    expect(browse.body.meta.total).toBe(2);
  });

  it("lists, filters by category/price, sorts and paginates", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const shoes = await createCategory("shoes", { nameEn: "Shoes", nameAm: "ጫማዎች", aliases: ["footwear"] });
    const coffee = await createCategory("coffee", { nameEn: "Coffee", nameAm: "ቡና" });
    await createProduct(seller, shoes.id, { name: "Leather Sandals", nameAm: "የቆዳ ጫማ", price: 1800 });
    await createProduct(seller, shoes.id, { name: "Running Shoe", price: 3200 });
    await createProduct(seller, coffee.id, { name: "Yirgacheffe Beans", nameAm: "የይርጋጨፌ ቡና", price: 900, stock: 0 });

    const byCat = await api().get("/api/v1/products?category=shoes&sort=price_asc");
    expect(byCat.body.data.map((p: { name: string }) => p.name)).toEqual(["Leather Sandals", "Running Shoe"]);
    const byPrice = await api().get("/api/v1/products?maxPrice=1000");
    expect(byPrice.body.data).toHaveLength(1);
    const inStock = await api().get("/api/v1/products?inStock=true");
    expect(inStock.body.data).toHaveLength(2);
    const paged = await api().get("/api/v1/products?pageSize=2&page=2");
    expect(paged.body.meta).toMatchObject({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
  });

  it.each([
    ["chama", ["Leather Sandals", "Running Shoe"]],
    ["ጫማ", ["Leather Sandals", "Running Shoe"]],
    ["CHAMMA", ["Leather Sandals", "Running Shoe"]],
    ["buna", ["Yirgacheffe Beans"]],
    ["yirga", ["Yirgacheffe Beans"]],
  ])("search %s", async (q, expected) => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const shoes = await createCategory("shoes", { nameEn: "Shoes", nameAm: "ጫማዎች" });
    const coffee = await createCategory("coffee", { nameEn: "Coffee", nameAm: "ቡና" });
    await createProduct(seller, shoes.id, { name: "Leather Sandals", nameAm: "የቆዳ ጫማ" });
    await createProduct(seller, shoes.id, { name: "Running Shoe" });
    await createProduct(seller, coffee.id, { name: "Yirgacheffe Beans", nameAm: "የይርጋጨፌ ቡና" });
    const res = await api().get("/api/v1/products").query({ q });
    expect(res.body.data.map((p: { name: string }) => p.name).sort()).toEqual([...expected].sort());
  });

  it("ranks exact Amharic name above category-only matches and returns suggestions", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const shoes = await createCategory("shoes", { nameEn: "Shoes", nameAm: "ጫማዎች", aliases: ["ጫማ"] });
    await createProduct(seller, shoes.id, { name: "Trail Boot" });
    await createProduct(seller, shoes.id, { name: "Sandal", nameAm: "ጫማ" });
    const res = await api().get("/api/v1/products").query({ q: "ጫማ" });
    expect(res.body.data[0].name).toBe("Sandal");
    const suggest = await api().get("/api/v1/search/suggest").query({ q: "cham" });
    expect(suggest.body.data.products.map((p: { name: string }) => p.name)).toContain("Sandal");
    expect(suggest.body.data.categories[0].slug).toBe("shoes");
  });

  it("admin synonyms extend search without code changes", async () => {
    const admin = await createAdmin();
    const seller = await createSeller(admin);
    const cat = await createCategory();
    await createProduct(seller, cat.id, { name: "Roasted Barley Snack" });
    expect((await api().get("/api/v1/products").query({ q: "kolo" })).body.data).toHaveLength(0);
    await api().post("/api/v1/admin/search/synonyms").set(auth(admin)).send({ term: "kolo", synonyms: ["ቆሎ", "roasted barley"] }).expect(201);
    expect((await api().get("/api/v1/products").query({ q: "ቆሎ" })).body.data).toHaveLength(1);
  });
});
