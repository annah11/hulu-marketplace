/**
 * Seed the database: categories and the first admin always; demo shops and products outside production.
 * Idempotent — safe to run repeatedly.  Usage: npm run db:seed
 */
import bcrypt from "bcryptjs";
import { db } from "@mnalesh/database";
import { uniqueSlug, slugify } from "../common/slug";
import { reindexAll } from "../modules/search/search.service";
import { CATEGORIES, DEMO_PRODUCTS, DEMO_SELLERS } from "./seed-data";

const DEMO_PASSWORD = "Mnalesh2026!";

async function seedCategories() {
  const ids = new Map<string, string>();
  for (const c of CATEGORIES) {
    const { parent: _p, ...data } = c as typeof c & { parent?: string };
    const row = await db.category.upsert({
      where: { slug: c.slug },
      create: { ...data, aliases: [...c.aliases] },
      update: { nameEn: c.nameEn, nameAm: c.nameAm, icon: c.icon, aliases: [...c.aliases], sortOrder: c.sortOrder },
    });
    ids.set(c.slug, row.id);
  }
  for (const c of CATEGORIES) {
    const parent = (c as { parent?: string }).parent;
    if (parent) await db.category.update({ where: { slug: c.slug }, data: { parentId: ids.get(parent) } });
  }
  return ids;
}

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin account");
    return;
  }
  await db.user.upsert({
    where: { email },
    create: { email, name: "Mnalesh Admin", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) },
    update: { role: "ADMIN", status: "ACTIVE" },
  });
  console.log(`Admin account: ${email}`);
}

async function seedDemo(categoryIds: Map<string, string>) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const sellerIds: string[] = [];
  for (const s of DEMO_SELLERS) {
    const user = await db.user.upsert({
      where: { email: s.email },
      create: { email: s.email, name: s.name, phone: s.phone, role: "SELLER", passwordHash },
      update: {},
    });
    const profile = await db.sellerProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id, shopName: s.shopName, slug: slugify(s.shopName), city: s.city, phone: s.phone,
        description: s.description, status: "APPROVED", approvedAt: new Date(),
      },
      update: {},
    });
    sellerIds.push(profile.id);
  }
  await db.user.upsert({
    where: { email: "buyer@mnalesh.local" },
    create: { email: "buyer@mnalesh.local", name: "Sara Mohammed", phone: "0944556677", passwordHash },
    update: {},
  });

  for (const p of DEMO_PRODUCTS) {
    const sellerId = sellerIds[p.seller]!;
    const exists = await db.product.findFirst({ where: { sellerId, name: p.name } });
    if (exists) continue;
    await db.product.create({
      data: {
        sellerId,
        categoryId: categoryIds.get(p.category)!,
        slug: uniqueSlug(p.name),
        name: p.name,
        nameAm: p.nameAm,
        description: p.description,
        descriptionAm: p.descriptionAm,
        priceCents: p.price * 100,
        compareAtPriceCents: p.compareAt ? p.compareAt * 100 : null,
        stock: p.stock,
        keywords: p.keywords ?? [],
        searchAliases: p.aliases ?? [],
        stockMovements: p.stock > 0 ? { create: { delta: p.stock, quantityAfter: p.stock, reason: "INITIAL", note: "Seed" } } : undefined,
      },
    });
  }
  console.log(`Demo data: ${DEMO_SELLERS.length} shops, ${DEMO_PRODUCTS.length} products (password for demo accounts: ${DEMO_PASSWORD})`);
}

async function main() {
  const categoryIds = await seedCategories();
  console.log(`Categories: ${categoryIds.size}`);
  await seedAdmin();
  if (process.env.NODE_ENV !== "production" || process.env.SEED_DEMO === "1") await seedDemo(categoryIds);
  console.log(`Search index rebuilt for ${await reindexAll()} products`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
