import { db, Prisma } from "@mnalesh/database";
import { createDictionary, type SearchDictionary } from "./dictionary/dictionary";
import { buildSearchText } from "./indexer";
import { analyzeQuery, candidateTerms, rankProducts, type AnalysedQuery, type RankableProduct } from "./ranker";

// ─── Dictionary (built-in JSON + admin synonyms) ────────────────────────────

const DICTIONARY_TTL_MS = 60_000;
let cached: { dictionary: SearchDictionary; loadedAt: number } | null = null;

export async function getDictionary(): Promise<SearchDictionary> {
  if (cached && Date.now() - cached.loadedAt < DICTIONARY_TTL_MS) return cached.dictionary;
  const rows = await db.searchSynonym.findMany({ where: { isActive: true } });
  const dictionary = createDictionary(rows.map((r) => ({ concept: `custom:${r.term}`, terms: [r.term, ...r.synonyms] })));
  cached = { dictionary, loadedAt: Date.now() };
  return dictionary;
}

export function invalidateDictionary() {
  cached = null;
}

// ─── Indexing ───────────────────────────────────────────────────────────────

const indexInclude = { category: { select: { nameEn: true, nameAm: true, aliases: true } } } as const;

export async function reindexProduct(productId: string) {
  const product = await db.product.findUnique({ where: { id: productId }, include: indexInclude });
  if (!product) return;
  await db.product.update({ where: { id: productId }, data: { normalizedSearchText: buildSearchText(product) } });
}

export async function reindexCategory(categoryId: string) {
  const ids = await db.product.findMany({ where: { categoryId }, select: { id: true } });
  for (const { id } of ids) await reindexProduct(id);
}

export async function reindexAll(): Promise<number> {
  let count = 0;
  let cursor: string | undefined;
  for (;;) {
    const batch = await db.product.findMany({
      take: 200,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
      include: indexInclude,
    });
    if (batch.length === 0) break;
    await db.$transaction(
      batch.map((p) => db.product.update({ where: { id: p.id }, data: { normalizedSearchText: buildSearchText(p) } })),
    );
    count += batch.length;
    cursor = batch[batch.length - 1]!.id;
  }
  return count;
}

// ─── Candidate retrieval ────────────────────────────────────────────────────

/** Products visible to shoppers: active, not deleted, from an approved seller, in an active category. */
export const PUBLIC_PRODUCT_WHERE = {
  status: "ACTIVE",
  deletedAt: null,
  seller: { status: "APPROVED" },
  category: { isActive: true },
} satisfies Prisma.ProductWhereInput;

const MAX_CANDIDATES = 300;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Use the trigram index to fetch candidate ids: substring match on any expanded term, or a fuzzy
 * word-similarity match (`<%`, threshold pg_trgm.word_similarity_threshold = 0.6) for typos.
 */
async function candidateIds(query: AnalysedQuery, filterIds: string[] | null): Promise<string[]> {
  const terms = candidateTerms(query);
  if (terms.length === 0) return [];
  const likeClauses = terms.map((t) => Prisma.sql`p."normalizedSearchText" ILIKE ${`%${escapeLike(t)}%`}`);
  const fuzzyClauses = query.tokens
    .filter((t) => t.key.length >= 4)
    .map((t) => Prisma.sql`${t.key} <% p."normalizedSearchText"`);
  const restrict = filterIds ? Prisma.sql`AND p.id = ANY(${filterIds})` : Prisma.empty;
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT p.id FROM "Product" p
    JOIN "SellerProfile" s ON s.id = p."sellerId"
    JOIN "Category" c ON c.id = p."categoryId"
    WHERE p.status = 'ACTIVE' AND p."deletedAt" IS NULL AND s.status = 'APPROVED' AND c."isActive" = true
      ${restrict}
      AND (${Prisma.join([...likeClauses, ...fuzzyClauses], " OR ")})
    LIMIT ${MAX_CANDIDATES}`;
  return rows.map((r) => r.id);
}

export const productCardInclude = {
  images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true, alt: true } },
  category: { select: { id: true, slug: true, nameEn: true, nameAm: true, aliases: true } },
  seller: { select: { id: true, shopName: true, slug: true, city: true } },
} satisfies Prisma.ProductInclude;

export type ProductCardRow = Prisma.ProductGetPayload<{ include: typeof productCardInclude }>;

export function toProductCard(p: ProductCardRow) {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    nameAm: p.nameAm,
    priceCents: p.priceCents,
    compareAtPriceCents: p.compareAtPriceCents,
    currency: p.currency,
    stock: p.stock,
    imageUrl: p.images[0]?.url ?? null,
    ratingAverage: Number(p.ratingAverage.toFixed(2)),
    ratingCount: p.ratingCount,
    salesCount: p.salesCount,
    category: { slug: p.category.slug, nameEn: p.category.nameEn, nameAm: p.category.nameAm },
    seller: { shopName: p.seller.shopName, slug: p.seller.slug, city: p.seller.city },
    createdAt: p.createdAt,
  };
}

export type ProductCard = ReturnType<typeof toProductCard>;

const asRankable = (p: ProductCardRow): RankableProduct & ProductCardRow => ({
  ...p,
  category: { ...p.category, nameEn: p.category.nameEn, nameAm: p.category.nameAm, aliases: p.category.aliases },
});

/**
 * Full-text multilingual search. Returns every matching product id ordered by relevance;
 * callers apply pagination / alternative sort orders.
 */
export async function searchProductIds(q: string, filterWhere: Prisma.ProductWhereInput) {
  const dictionary = await getDictionary();
  const query = analyzeQuery(q, dictionary);
  if (query.tokens.length === 0) return { ranked: [] as (RankableProduct & ProductCardRow)[], query };

  // Apply structured filters first (cheap, indexed) when present, then text-match within them.
  const hasFilters = Object.keys(filterWhere).length > 0;
  const filterIds = hasFilters
    ? (await db.product.findMany({ where: { AND: [PUBLIC_PRODUCT_WHERE, filterWhere] }, select: { id: true }, take: 5000 })).map((r) => r.id)
    : null;
  if (filterIds && filterIds.length === 0) return { ranked: [], query };

  const ids = await candidateIds(query, filterIds);
  if (ids.length === 0) return { ranked: [], query };
  const rows = await db.product.findMany({ where: { id: { in: ids } }, include: productCardInclude });
  const ranked = rankProducts(query, rows.map(asRankable)).map((r) => r.product);
  return { ranked, query };
}

export async function suggest(q: string, limit: number) {
  const dictionary = await getDictionary();
  const query = analyzeQuery(q, dictionary);
  if (query.tokens.length === 0) return { products: [], categories: [] };

  const { ranked } = await searchProductIds(q, {});
  const categories = await db.category.findMany({ where: { isActive: true } });
  const rankedCategories = rankProducts(
    query,
    categories.map((c) => ({
      id: c.id,
      name: c.nameEn,
      nameAm: c.nameAm,
      description: "",
      descriptionAm: null,
      keywords: c.aliases,
      searchAliases: [],
      category: null,
      stock: 1,
      ratingAverage: 0,
      ratingCount: 0,
      salesCount: 0,
      createdAt: c.createdAt,
    })),
  );
  const byId = new Map(categories.map((c) => [c.id, c]));
  return {
    products: ranked.slice(0, limit).map((p) => {
      const card = toProductCard(p);
      return { slug: card.slug, name: card.name, nameAm: card.nameAm, priceCents: card.priceCents, imageUrl: card.imageUrl };
    }),
    categories: rankedCategories.slice(0, 3).map((r) => {
      const c = byId.get(r.product.id)!;
      return { slug: c.slug, nameEn: c.nameEn, nameAm: c.nameAm };
    }),
  };
}
