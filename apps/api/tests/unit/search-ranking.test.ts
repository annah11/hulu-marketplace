import { describe, expect, it } from "vitest";
import { createDictionary } from "../../src/modules/search/dictionary/dictionary";
import { buildSearchText } from "../../src/modules/search/indexer";
import { analyzeQuery, candidateTerms, rankProducts, type RankableProduct } from "../../src/modules/search/ranker";

const dictionary = createDictionary();

const footwear = { nameEn: "Shoes", nameAm: "ጫማዎች", aliases: ["footwear", "chama"] };
const coffeeCat = { nameEn: "Coffee & Tea", nameAm: "ቡና እና ሻይ", aliases: ["buna"] };
const fashion = { nameEn: "Fashion", nameAm: "ፋሽን", aliases: ["clothes", "libs"] };
const electronics = { nameEn: "Electronics", nameAm: "ኤሌክትሮኒክስ", aliases: [] };

let seq = 0;
function product(p: Partial<RankableProduct> & { name: string }): RankableProduct {
  seq += 1;
  return {
    id: `p${seq}`,
    nameAm: null,
    description: "A quality product from a trusted Ethiopian seller.",
    descriptionAm: null,
    keywords: [],
    searchAliases: [],
    category: null,
    stock: 5,
    ratingAverage: 0,
    ratingCount: 0,
    salesCount: 0,
    createdAt: new Date("2026-01-01"),
    ...p,
  };
}

const catalogue = {
  englishShoe: product({ name: "Leather Running Shoe", category: footwear }),
  amharicShoe: product({ name: "Handmade Sandal", nameAm: "የቆዳ ጫማ", category: footwear }),
  amharicOnly: product({ name: "Kids Sneakers", nameAm: "የልጆች ጫማ", category: footwear }),
  coffee: product({ name: "Yirgacheffe Coffee Beans 1kg", nameAm: "የይርጋጨፌ ቡና", category: coffeeCat }),
  jebena: product({ name: "Clay Jebena", nameAm: "ጀበና", category: coffeeCat, description: "Traditional pot for brewing buna." }),
  dress: product({ name: "Habesha Kemis", nameAm: "የሀበሻ ቀሚስ", category: fashion, searchAliases: ["qemis"] }),
  phone: product({ name: "Samsung Galaxy A14", category: electronics, keywords: ["smartphone"] }),
  champagneGlass: product({ name: "Champagne Glass Set", category: null }),
  camera: product({ name: "Camera Bag", category: electronics }),
};
const all = Object.values(catalogue);

function search(q: string, items = all) {
  return rankProducts(analyzeQuery(q, dictionary), items).map((r) => r.product);
}

describe("multilingual retrieval", () => {
  it('"chama" (Latin-typed Amharic) finds shoe products', () => {
    const ids = search("chama").map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([catalogue.englishShoe.id, catalogue.amharicShoe.id, catalogue.amharicOnly.id]));
    expect(ids).not.toContain(catalogue.champagneGlass.id);
    expect(ids).not.toContain(catalogue.camera.id);
  });

  it("Amharic script query finds English-only shoe products through the dictionary", () => {
    const ids = search("ጫማ").map((p) => p.id);
    expect(ids).toContain(catalogue.englishShoe.id);
    expect(ids).toContain(catalogue.amharicShoe.id);
  });

  it("English query finds products named only in Amharic", () => {
    const ids = search("shoe").map((p) => p.id);
    expect(ids).toContain(catalogue.amharicOnly.id);
  });

  it("common spelling variants match", () => {
    for (const q of ["chamma", "CHAMA", "ch'ama"]) {
      expect(search(q).map((p) => p.id)).toContain(catalogue.amharicShoe.id);
    }
    expect(search("qemis")[0]!.id).toBe(catalogue.dress.id);
    expect(search("kemis")[0]!.id).toBe(catalogue.dress.id);
    expect(search("bunna").map((p) => p.id)).toContain(catalogue.coffee.id);
  });

  it("partial words match by prefix", () => {
    expect(search("yirga")[0]!.id).toBe(catalogue.coffee.id);
    expect(search("sams")[0]!.id).toBe(catalogue.phone.id);
  });

  it("synonyms match (smartphone/mobile → phone)", () => {
    expect(search("mobile").map((p) => p.id)).toContain(catalogue.phone.id);
    expect(search("ስልክ").map((p) => p.id)).toContain(catalogue.phone.id);
  });

  it("tolerates a typo in longer words", () => {
    expect(search("samsnug")[0]!.id).toBe(catalogue.phone.id);
  });

  it("does not return unrelated products for short near-misses", () => {
    expect(search("cha").map((p) => p.id)).not.toContain(catalogue.camera.id);
    expect(search("xyzzy")).toHaveLength(0);
  });

  it("requires every word of a two-word query to match", () => {
    const ids = search("coffee shoe").map((p) => p.id);
    expect(ids).toHaveLength(0);
  });

  it("multi-word dictionary phrases expand", () => {
    expect(search("traditional dress")[0]!.id).toBe(catalogue.dress.id);
  });
});

describe("relevance ranking", () => {
  it("ranks an exact name match above alias, category and description matches", () => {
    const exact = product({ name: "Buna", category: coffeeCat });
    const ranked = search("buna", [catalogue.jebena, catalogue.coffee, exact]);
    expect(ranked.map((p) => p.id)).toEqual([exact.id, catalogue.coffee.id, catalogue.jebena.id]);
  });

  it("ranks exact Amharic matches above synonym matches", () => {
    const ranked = search("ጫማ", [catalogue.englishShoe, catalogue.amharicShoe]);
    expect(ranked[0]!.id).toBe(catalogue.amharicShoe.id);
  });

  it("orders tiers: name > transliteration > alias > category > description > fuzzy", () => {
    const q = analyzeQuery("borsa", dictionary);
    const name = product({ name: "Borsa Classic" });
    const translit = product({ name: "Tote", nameAm: "ቦርሳ" });
    const alias = product({ name: "Tote Carrier", searchAliases: ["borsa"] });
    const category = product({ name: "Tote Carrier 2", category: { nameEn: "Borsa", nameAm: "x", aliases: [] } });
    const description = product({ name: "Tote Carrier 3", description: "Handy borsa for the market." });
    const fuzzy = product({ name: "Borsza Tote" });
    const ranked = rankProducts(q, [fuzzy, description, category, alias, translit, name]);
    expect(ranked.map((r) => r.product.id)).toEqual([name.id, translit.id, alias.id, category.id, description.id]);
    // Fuzzy-only match is suppressed because strong matches exist.
    expect(ranked.map((r) => r.product.id)).not.toContain(fuzzy.id);
  });

  it("still offers fuzzy matches when nothing better exists", () => {
    const fuzzy = product({ name: "Borsza Tote" });
    expect(search("borsa", [fuzzy])[0]!.id).toBe(fuzzy.id);
  });

  it("breaks ties by stock, then popularity", () => {
    const outOfStock = product({ name: "Shoe A", stock: 0, ratingAverage: 5, ratingCount: 100 });
    const popular = product({ name: "Shoe B", ratingAverage: 4.8, ratingCount: 50, salesCount: 200 });
    const plain = product({ name: "Shoe C" });
    expect(search("shoe", [plain, outOfStock, popular]).map((p) => p.id)).toEqual([popular.id, plain.id, outOfStock.id]);
  });
});

describe("dictionary configuration", () => {
  it("accepts extra groups at runtime (admin synonyms)", () => {
    const custom = createDictionary([{ concept: "kolo", terms: ["kolo", "ቆሎ", "roasted barley"] }]);
    const item = product({ name: "Roasted Barley Snack" });
    expect(rankProducts(analyzeQuery("ቆሎ", custom), [item])).toHaveLength(1);
    expect(rankProducts(analyzeQuery("ቆሎ", dictionary), [item])).toHaveLength(0);
  });

  it("blockLatin prevents English words from triggering Amharic groups", () => {
    const womenShoe = product({ name: "Elegant Heels", nameAm: "የሴት ጫማ" });
    const glassSet = product({ name: "Glass Set" });
    const ids = search("set", [womenShoe, glassSet]).map((p) => p.id);
    expect(ids[0]).toBe(glassSet.id);
  });
});

describe("indexer", () => {
  it("indexes Ge'ez, transliterated and English forms", () => {
    const text = buildSearchText({
      name: "Handmade Sandal",
      nameAm: "የቆዳ ጫማ",
      description: "Soft leather.",
      keywords: ["Sandals"],
      category: footwear,
    });
    for (const token of ["handmade", "ጫማ", "chama", "sandals", "shoes", "leather"]) {
      expect(text.split(" ")).toContain(token);
    }
  });

  it("produces candidate patterns from expansions", () => {
    const terms = candidateTerms(analyzeQuery("chama", dictionary));
    expect(terms).toEqual(expect.arrayContaining(["chama", "shoe", "ጫማ"]));
  });
});

describe("candidate retrieval terms", () => {
  it("include multi-word synonyms so phrase-only matches are fetched from the database", () => {
    const custom = createDictionary([{ concept: "kolo", terms: ["kolo", "ቆሎ", "roasted barley"] }]);
    expect(candidateTerms(analyzeQuery("ቆሎ", custom))).toContain("roasted barley");
  });
});
