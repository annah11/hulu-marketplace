import baseDictionary from "./base-dictionary.json" with { type: "json" };
import { allowedTypos, analyze, editDistance, type TokenForms } from "../text/normalize";

export type DictionaryGroup = {
  concept: string;
  terms: string[];
  /** Latin keys that must not trigger this group because they are common English words. */
  blockLatin?: string[];
};

/** A dictionary term analysed once: single words become tokens, multi-word terms become phrases. */
type AnalysedTerm = { tokens: TokenForms[]; phraseKey: string };

export type Expansion = {
  concept: string;
  /** Alternative single-word tokens equivalent to the query token. */
  tokens: TokenForms[];
  /** Multi-word equivalents, as space-joined Latin keys. */
  phrases: string[];
};

const MIN_TYPO_TERM_LENGTH = 5;

/**
 * Synonym / transliteration dictionary. Lookups are by Latin phonetic key, so a query in Ge'ez,
 * in Latin transliteration, or in English all land on the same group.
 */
export class SearchDictionary {
  private readonly groups: { concept: string; terms: AnalysedTerm[]; blockLatin: Set<string> }[] = [];
  /** phonetic key → indexes of groups containing a single-word term with that key */
  private readonly byKey = new Map<string, Set<number>>();

  constructor(groups: DictionaryGroup[]) {
    for (const group of groups) {
      const index = this.groups.length;
      const terms = group.terms
        .map((term) => analyze(term))
        .filter((tokens) => tokens.length > 0)
        .map((tokens) => ({ tokens, phraseKey: tokens.map((t) => t.key).join(" ") }));
      this.groups.push({
        concept: group.concept,
        terms,
        blockLatin: new Set((group.blockLatin ?? []).flatMap((k) => analyze(k).map((t) => t.key))),
      });
      for (const term of terms) {
        if (term.tokens.length !== 1) continue;
        const key = term.tokens[0]!.key;
        if (!key) continue;
        if (!this.byKey.has(key)) this.byKey.set(key, new Set());
        this.byKey.get(key)!.add(index);
      }
    }
  }

  get size(): number {
    return this.groups.length;
  }

  /** Groups whose vocabulary contains the token (exact phonetic key, or a near-miss for long words). */
  private lookup(token: TokenForms): Set<number> {
    const hits = new Set<number>(this.byKey.get(token.key) ?? []);
    if (hits.size === 0 && token.key.length >= MIN_TYPO_TERM_LENGTH) {
      const budget = allowedTypos(token.key.length);
      for (const [key, groupIds] of this.byKey) {
        if (key.length >= MIN_TYPO_TERM_LENGTH && editDistance(token.key, key, budget) <= budget) {
          groupIds.forEach((g) => hits.add(g));
        }
      }
    }
    if (!token.isEthiopic) {
      for (const g of [...hits]) if (this.groups[g]!.blockLatin.has(token.key)) hits.delete(g);
    }
    return hits;
  }

  expandToken(token: TokenForms): Expansion[] {
    return [...this.lookup(token)].map((g) => this.toExpansion(g));
  }

  /** Multi-word terms ("habesha kemis") matched against the whole normalised query. */
  expandPhrase(queryTokens: TokenForms[]): Expansion[] {
    if (queryTokens.length < 2) return [];
    const queryKey = queryTokens.map((t) => t.key).join(" ");
    const out: Expansion[] = [];
    this.groups.forEach((group, g) => {
      if (group.terms.some((t) => t.tokens.length > 1 && queryKey.includes(t.phraseKey))) {
        out.push(this.toExpansion(g));
      }
    });
    return out;
  }

  private toExpansion(g: number): Expansion {
    const group = this.groups[g]!;
    const tokens = group.terms.filter((t) => t.tokens.length === 1).map((t) => t.tokens[0]!);
    const phrases = group.terms.filter((t) => t.tokens.length > 1).map((t) => t.phraseKey);
    return { concept: group.concept, tokens, phrases };
  }
}

export const BASE_DICTIONARY_GROUPS: DictionaryGroup[] = (baseDictionary as { groups: DictionaryGroup[] }).groups;

export function createDictionary(extraGroups: DictionaryGroup[] = []): SearchDictionary {
  return new SearchDictionary([...BASE_DICTIONARY_GROUPS, ...extraGroups]);
}
