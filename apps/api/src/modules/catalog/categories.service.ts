import { db } from "@mnalesh/database";
import type { z } from "zod";
import type { categorySchema, updateCategorySchema } from "@mnalesh/validators";
import { conflict, notFound, unprocessable } from "../../common/errors";
import { slugify } from "../../common/slug";
import { reindexCategory } from "../search/search.service";

export async function listCategories({ includeInactive = false } = {}) {
  const categories = await db.category.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
    include: {
      _count: {
        select: { products: { where: { status: "ACTIVE", deletedAt: null, seller: { status: "APPROVED" } } } },
      },
    },
  });
  // Browsing a parent includes its subcategories (categoryTreeIds), so its count must too.
  const direct = new Map(categories.map((c) => [c.id, c._count.products]));
  const children = new Map<string, string[]>();
  for (const c of categories) if (c.parentId) children.set(c.parentId, [...(children.get(c.parentId) ?? []), c.id]);
  const total = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0; // defensive: a cycle must not loop forever
    seen.add(id);
    return (direct.get(id) ?? 0) + (children.get(id) ?? []).reduce((sum, child) => sum + total(child, seen), 0);
  };
  return categories.map(({ _count: _c, ...c }) => ({ ...c, productCount: total(c.id) }));
}

/** Category plus all descendant ids, so browsing a parent includes its subcategories. */
export async function categoryTreeIds(slug: string): Promise<string[] | null> {
  const all = await db.category.findMany({ where: { isActive: true }, select: { id: true, slug: true, parentId: true } });
  const root = all.find((c) => c.slug === slug);
  if (!root) return null;
  const ids = [root.id];
  for (let i = 0; i < ids.length; i++) {
    for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
  }
  return ids;
}

export async function createCategory(input: z.output<typeof categorySchema>) {
  const slug = input.slug ?? slugify(input.nameEn);
  if (await db.category.findUnique({ where: { slug } })) throw conflict("A category with this slug already exists");
  return db.category.create({ data: { ...input, slug, parentId: input.parentId ?? null } });
}

export async function updateCategory(id: string, input: z.output<typeof updateCategorySchema>) {
  const existing = await db.category.findUnique({ where: { id } });
  if (!existing) throw notFound("Category");
  if (input.parentId === id) throw unprocessable("A category cannot be its own parent");
  const updated = await db.category.update({ where: { id }, data: input });
  // Category names and aliases are part of every product's search text.
  if (input.nameEn || input.nameAm || input.aliases) await reindexCategory(id);
  return updated;
}

export async function deleteCategory(id: string) {
  const count = await db.product.count({ where: { categoryId: id } });
  if (count > 0) {
    throw conflict(`This category still has ${count} product(s). Move them or deactivate the category instead.`, "CATEGORY_IN_USE");
  }
  await db.category.delete({ where: { id } });
}
