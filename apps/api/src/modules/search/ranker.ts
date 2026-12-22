import type { Expansion, SearchDictionary } from "./dictionary/dictionary";
import { allowedTypos, analyze, editDistance, normalizeText, type TokenForms } from "./text/normalize";

/**
 * Relevance tiers (per query token). Higher tiers always dominate lower ones; within the
 * spec's priority order:
 *   1 exact product name · 2 exact Amharic · 3 transliteration · 4 aliases/synonyms ·
 *   5 category · 6 description · 7 fuzzy
 */
export const TIER = {
  EXACT_NAME: 100,
  EXACT_AMHARIC: 92,
  TRANSLITERATION: 85,
  NAME_PREFIX: 75,
  ALIAS: 68,
  SYNONYM: 62,
  ALIAS_PREFIX: 55,
  CATEGORY: 48,
  CATEGORY_SYNONYM: 44,
  DESCRIPTION: 32,
  DESCRIPTION_SYNONYM: 28,
  SKELETON: 24,
  FUZZY: 20,
} as const;

export type MatchTier = keyof typeof TIER;

/** Bonus when the entire query equals the product name (English or Amharic). */
const FULL_NAME_BONUS = 120;
/** Bonus when the whole multi-word query appears as a phrase in the name. */
const PHRASE_BONUS = 40;
const MIN_PREFIX_LENGTH = 2;
/** Scores at or above this per-token average count as "strong" results. */
const STRONG_THRESHOLD = TIER.DESCRIPTION_SYNONYM;

export type RankableProduct = {
  id: string;
  name: string;
  nameAm?: string | null;
  description: string;
  descriptionAm?: string | null;
  keywords: string[];
  searchAliases: string[];
  category: { nameEn: string; nameAm: string; aliases: string[] } | null;
  stock: number;
  ratingAverage: number;
  ratingCount: number;
  salesCount: number;
  createdAt: Date;
};

export type RankedResult<T extends RankableProduct> = {
  product: T;
  score: number;
  /** Best tier reached for each query token, in query order. */
  tiers: MatchTier[];
};

export type AnalysedQuery = {
  normalized: string;
  tokens: TokenForms[];
  expansions: Expansion[][];
  phraseExpansions: Expansion[];
};

export function analyzeQuery(query: string, dictionary: SearchDictionary): AnalysedQuery {
  const normalized = normalizeText(query);
  const tokens = analyze(query);
  return {
    normalized,
    tokens,
    expansions: tokens.map((t) => dictionary.expandToken(t)),
    phraseExpansions: dictionary.expandPhrase(tokens),
  };
}

type Field = { tokens: TokenForms[]; keyText: string };

function field(...texts: (string | null | undefined)[]): Field {
  const tokens = texts.flatMap((t) => analyze(t));
  return { tokens, keyText: ` ${tokens.map((t) => t.key).join(" ")} ` };
}

type ProductFields = {
  name: Field;
  amharic: Field;
  aliases: Field;
  category: Field;
  description: Field;
  normalizedName: string;
  normalizedNameAm: string;
};

function productFields(p: RankableProduct): ProductFields {
  return {
    name: field(p.name),
    amharic: field(p.nameAm),
    aliases: field(...p.keywords, ...p.searchAliases),
    category: field(p.category?.nameEn, p.category?.nameAm, ...(p.category?.aliases ?? [])),
    description: field(p.description.slice(0, 600), p.descriptionAm?.slice(0, 600)),
    normalizedName: normalizeText(p.name),
    normalizedNameAm: normalizeText(p.nameAm ?? ""),
  };
}

const hasKey = (f: Field, key: string) => key.length > 0 && f.tokens.some((t) => t.key === key);
/** Same English stem, both sides Latin-origin: "shoes" ↔ "shoe". */
const hasStem = (f: Field, token: TokenForms) =>
  !token.isEthiopic && f.tokens.some((t) => !t.isEthiopic && t.stem === token.stem);
const hasRaw = (f: Field, raw: string) => f.tokens.some((t) => t.raw === raw);
const hasPrefix = (f: Field, key: string) =>
  key.length >= MIN_PREFIX_LENGTH && f.tokens.some((t) => t.key.length > key.length && t.key.startsWith(key));
const hasPhrase = (f: Field, phrase: string) => f.keyText.includes(` ${phrase} `);

function synonymHit(f: Field, expansions: Expansion[]): boolean {
  return expansions.some((e) => e.tokens.some((t) => hasKey(f, t.key)) || e.phrases.some((p) => hasPhrase(f, p)));
}

function fuzzyHit(f: Field, token: TokenForms): boolean {
  const budget = allowedTypos(token.key.length);
  if (budget === 0) return false;
  return f.tokens.some((t) => t.key.length > 3 && editDistance(token.key, t.key, budget) <= budget);
}

function skeletonHit(f: Field, token: TokenForms): boolean {
  return token.skeleton.length >= 3 && token.key.length >= 4 && f.tokens.some((t) => t.skeleton === token.skeleton);
}

/** Best tier a single query token reaches in a product. */
function scoreToken(token: TokenForms, expansions: Expansion[], f: ProductFields): MatchTier | null {
  if (!token.isEthiopic && (hasRaw(f.name, token.raw) || hasStem(f.name, token))) return "EXACT_NAME";
  if (token.isEthiopic && (hasRaw(f.amharic, token.raw) || hasRaw(f.name, token.raw))) return "EXACT_AMHARIC";
  // Same phonetic key on a name token: Latin query ↔ Ge'ez name, or a spelling variant ("chamma").
  if (hasKey(f.amharic, token.key) || hasKey(f.name, token.key)) return "TRANSLITERATION";
  if (hasPrefix(f.name, token.key) || hasPrefix(f.amharic, token.key)) return "NAME_PREFIX";
  if (hasKey(f.aliases, token.key) || hasRaw(f.aliases, token.raw) || hasStem(f.aliases, token)) return "ALIAS";
  if (synonymHit(f.name, expansions) || synonymHit(f.amharic, expansions) || synonymHit(f.aliases, expansions)) {
    return "SYNONYM";
  }
  if (hasPrefix(f.aliases, token.key)) return "ALIAS_PREFIX";
  if (hasKey(f.category, token.key) || hasStem(f.category, token) || hasPrefix(f.category, token.key)) return "CATEGORY";
  if (synonymHit(f.category, expansions)) return "CATEGORY_SYNONYM";
  if (hasKey(f.description, token.key) || hasStem(f.description, token)) return "DESCRIPTION";
  if (synonymHit(f.description, expansions)) return "DESCRIPTION_SYNONYM";
  if (skeletonHit(f.name, token) || skeletonHit(f.amharic, token) || skeletonHit(f.aliases, token)) return "SKELETON";
  if (fuzzyHit(f.name, token) || fuzzyHit(f.amharic, token) || fuzzyHit(f.aliases, token)) return "FUZZY";
  return null;
}

/**
 * Rank candidate products for a query.
 *
 * - Every query token must match something (AND semantics). For queries of 3+ words one token
 *   may be missing, at a penalty, so long natural-language queries still work.
 * - Fuzzy/skeleton-only matches are dropped whenever stronger matches exist, so near-miss
 *   spellings never push unrelated products into otherwise good results.
 * - Ties are broken by availability, rating, popularity and recency.
 */
export function rankProducts<T extends RankableProduct>(query: AnalysedQuery, candidates: T[]): RankedResult<T>[] {
  if (query.tokens.length === 0) return [];
  const allowedMisses = query.tokens.length >= 3 ? 1 : 0;
  const results: RankedResult<T>[] = [];

  for (const product of candidates) {
    const f = productFields(product);
    const tiers: (MatchTier | null)[] = query.tokens.map((token, i) =>
      scoreToken(token, [...(query.expansions[i] ?? []), ...query.phraseExpansions], f),
    );
    const misses = tiers.filter((t) => t === null).length;
    if (misses > allowedMisses) continue;

    let score = tiers.reduce((sum, t) => sum + (t ? TIER[t] : 0), 0) / query.tokens.length;
    score -= misses * 15;
    if (query.normalized === f.normalizedName || (f.normalizedNameAm && query.normalized === f.normalizedNameAm)) {
      score += FULL_NAME_BONUS;
    } else if (query.tokens.length > 1 && (` ${f.normalizedName} `.includes(` ${query.normalized} `) ||
      ` ${f.normalizedNameAm} `.includes(` ${query.normalized} `))) {
      score += PHRASE_BONUS;
    }
    if (score <= 0) continue;
    results.push({ product, score, tiers: tiers.map((t) => t ?? "FUZZY") });
  }

  const hasStrong = results.some((r) => r.score >= STRONG_THRESHOLD);
  const filtered = hasStrong ? results.filter((r) => r.tiers.some((t) => TIER[t] > TIER.SKELETON)) : results;

  return filtered.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.product.stock > 0) - Number(a.product.stock > 0) ||
      popularity(b.product) - popularity(a.product) ||
      b.product.createdAt.getTime() - a.product.createdAt.getTime(),
  );
}

function popularity(p: RankableProduct): number {
  return p.ratingAverage * Math.log10(p.ratingCount + 1) + Math.log10(p.salesCount + 1);
}

/** All Latin keys / raw forms worth sending to the database as candidate patterns. */
export function candidateTerms(query: AnalysedQuery): string[] {
  const terms = new Set<string>();
  query.tokens.forEach((t, i) => {
    if (t.raw.length >= 2) terms.add(t.raw);
    if (t.key.length >= 2) terms.add(t.key);
    if (t.skeleton) terms.add(t.skeleton);
    for (const exp of query.expansions[i] ?? []) {
      exp.tokens.forEach((et) => {
        if (et.key.length >= 2) terms.add(et.key);
        if (et.isEthiopic) terms.add(et.raw);
      });
      // Multi-word synonyms ("roasted barley") must be retrievable as phrases too.
      exp.phrases.forEach((p) => terms.add(p));
    }
  });
  for (const exp of query.phraseExpansions) exp.tokens.forEach((et) => et.key.length >= 2 && terms.add(et.key));
  return [...terms].slice(0, 40);
}
