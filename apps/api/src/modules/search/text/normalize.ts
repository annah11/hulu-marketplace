import { containsEthiopic, foldEthiopicHomophones, stripEthiopicPunctuation, transliterateEthiopic } from "./ethiopic";

/**
 * Base text normalisation applied to every piece of searchable text and every query:
 * Unicode NFC → lowercase → Latin diacritics removed → Ethiopic homophones folded →
 * punctuation to spaces → whitespace collapsed.
 */
export function normalizeText(input: string): string {
  const nfc = input.normalize("NFC").toLowerCase();
  // Strip combining marks from Latin letters (é → e, ä → a) without touching Ethiopic syllables,
  // which are precomposed code points and survive NFD unchanged.
  const noDiacritics = nfc.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
  const folded = foldEthiopicHomophones(stripEthiopicPunctuation(noDiacritics));
  return folded
    .replace(/['’`ʼ]/g, "") // apostrophes used for ejectives: t'ej → tej
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(normalized: string): string[] {
  return normalized.split(" ").filter((t) => t.length > 0);
}

/**
 * Phonetic key for Latin-script tokens. Collapses the spelling variation seen when Amharic words
 * are typed in Latin letters, so "chamma", "chama", "ch'ama" share one key; "qemis"/"kemis" too.
 *
 * Rules (applied in order): ph→p, kh→h, q→k, c (not ch)→k, tz→ts, ee→i, oo/ou→u, final ai→ay,
 * doubled letters collapsed.
 */
export function latinKey(token: string): string {
  let t = token.toLowerCase();
  t = t.replace(/ph/g, "p").replace(/kh/g, "h").replace(/q/g, "k");
  t = t.replace(/c(?!h)/g, "k");
  t = t.replace(/tz/g, "ts");
  t = t.replace(/ee/g, "i").replace(/oo|ou/g, "u").replace(/ai\b/g, "ay");
  t = t.replace(/(.)\1+/g, "$1");
  return t;
}

/** Consonant skeleton: latin key without vowels. "libs" and "lbs" (ልብስ) both → "lbs". */
export function consonantSkeleton(key: string): string {
  return key.replace(/[aeiou]/g, "");
}

export type TokenForms = {
  /** The normalised token as written (Latin or Ge'ez, homophones folded). */
  raw: string;
  /** Latin phonetic key — Ge'ez tokens are transliterated first. */
  key: string;
  /** Consonant skeleton of `key`, or "" when too short to be meaningful. */
  skeleton: string;
  /** English plural-folded key for Latin-origin tokens ("shoes" → "shoe"); equals `key` for Ge'ez. */
  stem: string;
  isEthiopic: boolean;
};

/** Minimal English plural folding. Not applied to transliterated Amharic (ቀሚስ → "kemis" keeps its s). */
export function englishStem(key: string): string {
  if (key.length <= 3) return key;
  if (key.endsWith("ies")) return `${key.slice(0, -3)}y`;
  if (/(?:s|x|z|ch|sh)es$/.test(key)) return key.slice(0, -2);
  if (key.endsWith("s") && !key.endsWith("ss") && !key.endsWith("us")) return key.slice(0, -1);
  return key;
}

const MIN_SKELETON_LENGTH = 3;

export function tokenForms(token: string): TokenForms {
  const isEthiopic = containsEthiopic(token);
  const latin = isEthiopic ? transliterateEthiopic(token) : token;
  const key = latinKey(latin.replace(/\s+/g, ""));
  const skeleton = consonantSkeleton(key);
  return {
    raw: token,
    key,
    skeleton: skeleton.length >= MIN_SKELETON_LENGTH ? skeleton : "",
    stem: isEthiopic ? key : englishStem(key),
    isEthiopic,
  };
}

/** Normalise + tokenise + compute all forms. */
export function analyze(text: string | null | undefined): TokenForms[] {
  if (!text) return [];
  return tokenize(normalizeText(text)).map(tokenForms);
}

/** Restricted Damerau–Levenshtein (optimal string alignment) distance, bounded for speed. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prevPrev: number[] = new Array(b.length + 1).fill(0);
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, (prevPrev[j - 2] ?? 0) + 1);
      }
      curr[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prevPrev.splice(0, prevPrev.length, ...prev);
    prev = curr;
  }
  return prev[b.length] ?? max + 1;
}

/** Typo tolerance grows with word length; very short words must match exactly. */
export function allowedTypos(length: number): number {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  return 2;
}
