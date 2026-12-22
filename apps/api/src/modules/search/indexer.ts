import { analyze } from "./text/normalize";

export type IndexableProduct = {
  name: string;
  nameAm?: string | null;
  description: string;
  descriptionAm?: string | null;
  keywords?: string[];
  searchAliases?: string[];
  category?: { nameEn: string; nameAm: string; aliases?: string[] } | null;
};

/** Descriptions can be long; only the opening words carry most of the meaning. */
const MAX_DESCRIPTION_TOKENS = 60;

/**
 * Build `Product.normalizedSearchText`: a de-duplicated bag of every searchable token in three
 * forms — folded Ge'ez, Latin phonetic key, and consonant skeleton. A trigram (pg_trgm) GIN index
 * on this column lets Postgres retrieve candidates for queries in any script cheaply; precise
 * relevance ranking happens afterwards in `ranker.ts`.
 */
export function buildSearchText(product: IndexableProduct): string {
  const sources = [
    product.name,
    product.nameAm,
    ...(product.keywords ?? []),
    ...(product.searchAliases ?? []),
    product.category?.nameEn,
    product.category?.nameAm,
    ...(product.category?.aliases ?? []),
  ];
  const tokens = new Set<string>();
  const add = (text: string | null | undefined, limit = Infinity) => {
    analyze(text)
      .slice(0, limit)
      .forEach((t) => {
        tokens.add(t.raw);
        if (t.key) tokens.add(t.key);
        if (t.isEthiopic && t.skeleton) tokens.add(t.skeleton);
      });
  };
  sources.forEach((s) => add(s));
  add(product.description, MAX_DESCRIPTION_TOKENS);
  add(product.descriptionAm, MAX_DESCRIPTION_TOKENS);
  return [...tokens].join(" ");
}
