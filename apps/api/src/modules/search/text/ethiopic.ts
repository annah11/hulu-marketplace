/**
 * Ethiopic (Ge'ez / ፊደል) script utilities for Amharic search.
 *
 * The Ethiopic Unicode block lays syllables out in rows of 8: a consonant series followed by
 * its seven vowel "orders" (ä, u, i, a, e, ə, o) and, for most rows, a labialised ʷa form.
 * We exploit that layout: consonant = row base, vowel = offset within the row.
 *
 * Romanisation follows the informal spelling Ethiopians actually type (e.g. ጫማ → "chama",
 * ቡና → "buna", ክትፎ → "kitfo", ልብስ → "libs"), not a scholarly scheme, because the goal is to
 * match what users type on Latin keyboards.
 */

const ETHIOPIC_START = 0x1200;
const ETHIOPIC_END = 0x137f;

/** Row base code point → Latin consonant. Homophones share a spelling (ሀ/ሐ/ኀ → h, ሰ/ሠ → s, አ/ዐ → ""). */
const CONSONANTS: Record<number, string> = {
  0x1200: "h", // ሀ
  0x1208: "l", // ለ
  0x1210: "h", // ሐ
  0x1218: "m", // መ
  0x1220: "s", // ሠ
  0x1228: "r", // ረ
  0x1230: "s", // ሰ
  0x1238: "sh", // ሸ
  0x1240: "k", // ቀ  (q is folded to k: users type both "qemis" and "kemis")
  0x1250: "k", // ቐ
  0x1260: "b", // በ
  0x1268: "v", // ቨ
  0x1270: "t", // ተ
  0x1278: "ch", // ቸ
  0x1280: "h", // ኀ
  0x1290: "n", // ነ
  0x1298: "ny", // ኘ
  0x12a0: "", // አ (glottal carrier)
  0x12a8: "k", // ከ
  0x12b8: "h", // ኸ
  0x12c8: "w", // ወ
  0x12d0: "", // ዐ (pharyngeal carrier, homophone of አ)
  0x12d8: "z", // ዘ
  0x12e0: "zh", // ዠ
  0x12e8: "y", // የ
  0x12f0: "d", // ደ
  0x12f8: "d", // ዸ
  0x1300: "j", // ጀ
  0x1308: "g", // ገ
  0x1318: "g", // ጘ
  0x1320: "t", // ጠ  (ejective t' folded to t)
  0x1328: "ch", // ጨ (ejective ch' folded to ch)
  0x1330: "p", // ጰ
  0x1338: "ts", // ጸ
  0x1340: "ts", // ፀ
  0x1348: "f", // ፈ
  0x1350: "p", // ፐ
};

/** Labialised series (ቈ ኰ ጐ ኈ) use a different in-row layout. */
const LABIALISED: Record<number, string> = {
  0x1248: "kw", // ቈ
  0x1258: "kw", // ቘ
  0x1288: "hw", // ኈ
  0x12b0: "kw", // ኰ
  0x12c0: "kw", // ዀ
  0x1310: "gw", // ጐ
};

/** Vowel for each order within a standard row. Order 5 (sixth order, ə) is contextual — see transliterate. */
const VOWELS = ["e", "u", "i", "a", "e", "", "o", "wa"] as const;
const LABIALISED_VOWELS = ["e", "", "i", "a", "e", "", "", ""] as const;
const SIXTH_ORDER = 5;
/** ሀ ሐ ኀ ኸ — rows whose first order is pronounced with "a". */
const LARYNGEAL_ROWS = new Set([0x1200, 0x1210, 0x1280, 0x12b8]);

/**
 * Homophone folding for Ge'ez text: letters that sound identical in modern Amharic are mapped to
 * one canonical series so that "ሐበሻ" and "ሀበሻ", or "ፀሐይ" and "ጸሀይ", compare equal.
 */
const HOMOPHONE_ROW_MAP: Record<number, number> = {
  0x1210: 0x1200, // ሐ → ሀ
  0x1280: 0x1200, // ኀ → ሀ
  0x12b8: 0x1200, // ኸ → ሀ
  0x1220: 0x1230, // ሠ → ሰ
  0x12d0: 0x12a0, // ዐ → አ
  0x1340: 0x1338, // ፀ → ጸ
};

/** Ethiopic punctuation (፡ ። ፣ ፤ ፥ ፦ ፧ ፨) and digits are treated as separators. */
const ETHIOPIC_PUNCTUATION = /[\u1360-\u1368]/g;

export function isEthiopicChar(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return cp >= ETHIOPIC_START && cp <= ETHIOPIC_END;
}

export function containsEthiopic(text: string): boolean {
  for (const ch of text) if (isEthiopicChar(ch)) return true;
  return false;
}

export function stripEthiopicPunctuation(text: string): string {
  return text.replace(ETHIOPIC_PUNCTUATION, " ");
}

/** Fold homophone series so equivalent spellings compare equal. Non-Ethiopic characters pass through. */
export function foldEthiopicHomophones(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < ETHIOPIC_START || cp > ETHIOPIC_END) {
      out += ch;
      continue;
    }
    const row = cp - ((cp - ETHIOPIC_START) % 8);
    const target = HOMOPHONE_ROW_MAP[row];
    out += target === undefined ? ch : String.fromCodePoint(target + (cp - row));
  }
  return out;
}

type Syllable = { consonant: string; vowel: string; sixthOrder: boolean } | { literal: string };

function decompose(ch: string): Syllable {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp < ETHIOPIC_START || cp > ETHIOPIC_END) return { literal: ch };
  const offset = (cp - ETHIOPIC_START) % 8;
  const row = cp - offset;

  const lab = LABIALISED[row];
  if (lab !== undefined) {
    return { consonant: lab, vowel: LABIALISED_VOWELS[offset] ?? "", sixthOrder: false };
  }
  const consonant = CONSONANTS[row];
  if (consonant === undefined) return { literal: " " }; // punctuation / numerals / unassigned
  let vowel: string = VOWELS[offset] ?? "";
  if (consonant === "") {
    // Vowel carriers (አ/ዐ): first order is read "a" (አዲስ → adis); sixth order "ə" → "i" (እንጀራ → injera).
    if (offset === 0) vowel = "a";
    if (offset === SIXTH_ORDER) return { consonant: "", vowel: "i", sixthOrder: false };
  } else if (offset === 0 && LARYNGEAL_ROWS.has(row)) {
    // After laryngeals the first order is pronounced "a": ሀበሻ/ሐበሻ → habesha.
    vowel = "a";
  }
  return { consonant, vowel, sixthOrder: offset === SIXTH_ORDER };
}

/**
 * Transliterate Ethiopic text to the informal Latin spelling Ethiopians commonly type.
 *
 * Sixth-order (ə) handling mirrors everyday spelling: the epenthetic vowel is written "i" on the
 * first syllable of a multi-syllable word (ክትፎ → kitfo, ልብስ → libs, ስጋ → siga) and dropped
 * elsewhere (ቤት → bet). Latin characters are passed through unchanged.
 */
export function transliterateEthiopic(text: string): string {
  const words = stripEthiopicPunctuation(text).split(/(\s+)/);
  return words
    .map((word) => {
      if (!containsEthiopic(word)) return word;
      const chars = [...word];
      let out = "";
      chars.forEach((ch, index) => {
        const syl = decompose(ch);
        if ("literal" in syl) {
          out += syl.literal;
          return;
        }
        let vowel = syl.vowel;
        if (syl.sixthOrder) {
          const isFirst = index === 0;
          const hasMore = index < chars.length - 1 && isEthiopicChar(chars[index + 1] ?? "");
          vowel = isFirst && hasMore ? "i" : "";
        }
        out += syl.consonant + vowel;
      });
      return out;
    })
    .join("");
}
