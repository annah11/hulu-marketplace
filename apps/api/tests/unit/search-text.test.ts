import { describe, expect, it } from "vitest";
import {
  containsEthiopic,
  foldEthiopicHomophones,
  transliterateEthiopic,
} from "../../src/modules/search/text/ethiopic";
import {
  analyze,
  consonantSkeleton,
  editDistance,
  englishStem,
  latinKey,
  normalizeText,
} from "../../src/modules/search/text/normalize";

describe("transliterateEthiopic", () => {
  it.each([
    ["ጫማ", "chama"],
    ["ቡና", "buna"],
    ["ቀሚስ", "kemis"],
    ["ማር", "mar"],
    ["ቅቤ", "kibe"],
    ["ጤፍ", "tef"],
    ["እንጀራ", "injera"],
    ["በርበሬ", "berbere"],
    ["ሽሮ", "shiro"],
    ["ልብስ", "libs"],
    ["ክትፎ", "kitfo"],
    ["ስጋ", "siga"],
    ["ቤት", "bet"],
    ["ሀበሻ", "habesha"],
    ["ሐበሻ", "habesha"],
    ["አዲስ አበባ", "adis abeba"],
    ["ቦርሳ", "borsa"],
    ["ሳሙና", "samuna"],
    ["ጀበና", "jebena"],
  ])("%s → %s", (amharic, latin) => {
    expect(transliterateEthiopic(amharic)).toBe(latin);
  });

  it("passes Latin text through unchanged", () => {
    expect(transliterateEthiopic("Nike ጫማ 42")).toBe("Nike chama 42");
  });

  it("treats Ethiopic punctuation as whitespace", () => {
    expect(transliterateEthiopic("ቡና፣ሻይ።")).toBe("buna shay ");
  });
});

describe("homophone folding", () => {
  it("maps equivalent Ge'ez series to one spelling", () => {
    expect(foldEthiopicHomophones("ሐበሻ")).toBe(foldEthiopicHomophones("ሀበሻ"));
    expect(foldEthiopicHomophones("ፀሐይ")).toBe(foldEthiopicHomophones("ጸሀይ"));
    expect(foldEthiopicHomophones("ሠላም")).toBe(foldEthiopicHomophones("ሰላም"));
    expect(foldEthiopicHomophones("ዐይን")).toBe(foldEthiopicHomophones("አይን"));
  });

  it("detects Ethiopic script", () => {
    expect(containsEthiopic("ጫማ")).toBe(true);
    expect(containsEthiopic("chama")).toBe(false);
  });
});

describe("normalizeText", () => {
  it("lowercases, strips diacritics and punctuation, collapses whitespace", () => {
    expect(normalizeText("  Café   CRÈME!! ")).toBe("cafe creme");
  });

  it("removes apostrophes used for ejectives", () => {
    expect(normalizeText("T'ej")).toBe("tej");
  });

  it("applies Unicode NFC so composed and decomposed input match", () => {
    expect(normalizeText("e\u0301")).toBe(normalizeText("é"));
  });
});

describe("latinKey — spelling variations", () => {
  it.each([
    ["chamma", "chama"],
    ["CHAMA", "chama"],
    ["qemis", "kemis"],
    ["bunna", "buna"],
    ["teff", "tef"],
    ["shai", "shay"],
    ["tzehay", "tsehay"],
  ])("%s → %s", (input, key) => {
    expect(latinKey(normalizeText(input))).toBe(key);
  });

  it("gives Latin and Ge'ez spellings the same key", () => {
    expect(analyze("ጫማ")[0]!.key).toBe(analyze("chamma")[0]!.key);
    expect(analyze("ቀሚስ")[0]!.key).toBe(analyze("qemis")[0]!.key);
  });

  it("builds consonant skeletons for vowel-variant matching", () => {
    expect(consonantSkeleton("libs")).toBe(consonantSkeleton("lbs"));
  });
});

describe("englishStem", () => {
  it.each([
    ["shoes", "shoe"],
    ["dresses", "dress"],
    ["batteries", "battery"],
    ["glass", "glass"],
    ["bus", "bus"],
  ])("%s → %s", (word, stem) => expect(englishStem(word)).toBe(stem));

  it("is not applied to transliterated Amharic", () => {
    expect(analyze("ቀሚስ")[0]!.stem).toBe("kemis");
  });
});

describe("editDistance", () => {
  it("counts substitutions, insertions, deletions and transpositions", () => {
    expect(editDistance("chama", "chama")).toBe(0);
    expect(editDistance("chama", "chamo")).toBe(1);
    expect(editDistance("berbere", "bereber")).toBe(2);
    expect(editDistance("coffee", "cofefe")).toBe(1);
  });

  it("stops early beyond the bound", () => {
    expect(editDistance("phone", "television", 2)).toBe(3);
  });
});
