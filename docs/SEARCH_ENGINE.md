# Mnalesh Multilingual Search

Ethiopian shoppers search in English, in Amharic script (ፊደል), and in Amharic typed with Latin letters, with inconsistent spelling ("chama", "chamma", "ch'ama"). Mnalesh treats all three as one search problem. It needs no external search service: everything runs inside the API and Postgres (`pg_trgm`).

Code: [`apps/api/src/modules/search/`](../apps/api/src/modules/search)

| File | Role |
|---|---|
| `text/ethiopic.ts` | Ge'ez detection, homophone folding, transliteration into the informal Latin spellings people type |
| `text/normalize.ts` | Normalisation, tokenising, the Latin phonetic key, consonant skeleton, English plural stemming, typo budget |
| `dictionary/base-dictionary.json` + `dictionary.ts` | 67 concept groups (EN, AM, Latin variants), merged with the admin-managed `SearchSynonym` rows |
| `indexer.ts` | Builds `Product.normalizedSearchText` |
| `ranker.ts` | Tiered relevance scoring |
| `search.service.ts` | Candidate retrieval (SQL), ranking, suggestions, reindex |

## 1. Normalisation (index time and query time)

`normalizeText` runs the same steps on both sides: Unicode NFC → lowercase → Latin diacritics removed → **Ethiopic homophones folded** (ሐ/ኀ→ሀ, ሠ→ሰ, ዐ→አ, ፀ→ጸ…) → Ethiopic punctuation (፡ ። ፣ …) and other punctuation turned into spaces → whitespace collapsed. After folding, "ሐበሻ" and "ሀበሻ" compare equal.

Each token is then expanded into **forms**:

| Form | Example: ጫማ | Example: "chamma" | Purpose |
|---|---|---|---|
| `raw` | ጫማ | chamma | Exact matches |
| `key` (Latin phonetic key) | chama | chama | Script-independent match: Ge'ez is transliterated first, then the Latin rules apply |
| `skeleton` (consonants) | chm | chm | Tolerates dropped or changed vowels ("lbs" ↔ ልብስ "libs") |
| `stem` | chama | chamma | English plurals ("shoes" → "shoe"); never applied to transliterated Amharic |

**Transliteration** uses the layout of the Ethiopic Unicode block: each row is one consonant, and the position within the row gives the vowel order. The output follows the informal spelling Ethiopians actually type (ቡና → buna, ክትፎ → kitfo, ቀሚስ → kemis), not a scholarly scheme. The sixth-order vowel (ə) is dropped or kept depending on context.

**Latin key rules**, applied in order: ph→p, kh→h, q→k, c (not ch)→k, tz→ts, ee→i, oo/ou→u, a final ai→ay, then doubled letters collapsed. After these rules, "qemis" and "kemis", or "chamma" and "chama", share one key.

## 2. Dictionary and synonyms

Each group lists words that mean the same thing, for example `shoe`: shoe, shoes, sneaker, ጫማ, chama. Lookups use the phonetic key, so a query in any script lands on the same group, and Amharic transliterations are generated automatically. `blockLatin` stops auto-generated keys that happen to be English words (ሴት → "set") from triggering a group for Latin queries. Admins add groups at runtime (**Admin → Search vocabulary**, `/admin/search/synonyms`). The dictionary cache is invalidated on every change.

## 3. Indexing

`normalizedSearchText` is a de-duplicated bag of the raw, key and skeleton forms of every token in:
- the name and Amharic name
- keywords and search aliases
- the category names and aliases
- the first words of each description

A **GIN trigram index** (`product_search_trgm_idx`) covers this column.

Products are reindexed on create and update, and when their category changes. `npm run reindex` and `POST /admin/search/reindex` rebuild everything.

## 4. Retrieval

`candidateIds` runs one SQL query, restricted to publicly visible products (active, not deleted, approved seller, active category) and to any structured filters:
- `ILIKE '%term%'` for every expanded term (query forms plus dictionary expansions).
- `key <% normalizedSearchText` (pg_trgm word similarity, default threshold 0.6) for tokens of 4 or more characters, which catches typos.
- At most 300 candidates. All of these clauses can use the trigram index.

## 5. Ranking

Each query token gets the **best tier** it reaches in a product:

| Tier | Score | Meaning |
|---|---|---|
| EXACT_NAME | 100 | A Latin token appears as written (or as the same English stem) in the name |
| EXACT_AMHARIC | 92 | A Ge'ez token appears as written in the Amharic or English name |
| TRANSLITERATION | 85 | Same phonetic key as a name token (Latin ↔ Ge'ez, spelling variants) |
| NAME_PREFIX | 75 | The query is the beginning of a name word (min 2 chars) |
| ALIAS | 68 | Keyword or search alias |
| SYNONYM | 62 | Dictionary or admin synonym found in the name or aliases |
| ALIAS_PREFIX | 55 | Prefix of an alias |
| CATEGORY | 48 | Category name or alias |
| CATEGORY_SYNONYM | 44 | Synonym of the category |
| DESCRIPTION | 32 | Description |
| DESCRIPTION_SYNONYM | 28 | Synonym in the description |
| SKELETON | 24 | Same consonant skeleton (keys of 4+ characters) |
| FUZZY | 20 | Edit distance within the typo budget: 0 for ≤3 characters, 1 for ≤6, 2 beyond that |

A product's score is the sum over its tokens, plus **+120** when the whole query equals the product name and **+40** when the multi-word query appears as a phrase in the name.

When any product matches strongly, products that matched only through fuzzy or skeleton hits are dropped. This stops near-miss spellings from pushing unrelated items into good results.

Ties are broken in this order:
1. in stock before out of stock
2. a popularity score of `rating × log10(ratingCount + 1) + log10(salesCount + 1)`
3. newest first

An explicit `sort` (price, newest, rating, popular) re-orders the matched set, and the relevance filter still applies.

## 6. Suggestions and the web UI

`GET /search/suggest?q=` returns the top products (name, Amharic name, price, image) and up to 3 categories, ranked by the same engine.

The header search box (`apps/web/components/search-box.tsx`):
- is an ARIA combobox with a 250 ms debounce, ⌘K / Ctrl+K to focus, and arrow-key navigation
- keeps a local **search history** (the last 8 queries, which can be cleared)
- sends Enter to `/products?q=`

The results page offers filters for category, price range, in-stock and sort, all reflected in the URL.

## 7. Examples (all covered by tests)

| Query | Finds |
|---|---|
| `ጫማ`, `chama`, `chamma`, `shoes` | Shoes and sandals, whether they are named in English or Amharic |
| `ቡና`, `buna`, `coffee` | Coffee beans and a jebena (ጀበና) |
| `qemis` / `kemis` / `ቀሚስ` | Habesha dresses (ቀሚስ) |
| `samsnug` (typo) | The Samsung phone (fuzzy) |
| `ሐበሻ` vs `ሀበሻ` | The same results (homophone folding) |

## 8. Tests

- `apps/api/tests/unit/search-text.test.ts` (12 cases): transliteration, folding, keys, skeletons, stemming.
- `apps/api/tests/unit/search-ranking.test.ts` (21 cases): tier order, exact over fuzzy, the strong-match cut-off, tie-breaks, the cross-script cases above.
- Integration tests in `apps/api/tests/integration`: search through the HTTP API with filters, suggestions, admin synonyms and reindex.
- E2E: Amharic search on a mobile viewport.

## 9. Limits and next steps

- The engine is lexical, not semantic. Image or AI search would need an embedding service (P3.4 in the implementation plan).
- The candidate cap is 300 per query. Beyond roughly 100k products, add `tsvector` or a dedicated engine (Meilisearch or Typesense with a custom tokenizer that reuses `ethiopic.ts`).
- Tigrinya and Afaan Oromo are not yet tuned. They use Ge'ez and Latin script respectively, and the normalisation already handles both scripts.
