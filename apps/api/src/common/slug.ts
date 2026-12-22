import { randomBytes } from "node:crypto";
import { transliterateEthiopic } from "../modules/search/text/ethiopic";

/** URL slug from English or Amharic text: "የቆዳ ጫማ" → "yekoda-chama". */
export function slugify(text: string, maxLength = 60): string {
  const base = transliterateEthiopic(text.normalize("NFC"))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return base || "item";
}

/** Slug with a short random suffix to keep it unique without a lookup loop. */
export function uniqueSlug(text: string): string {
  return `${slugify(text, 50)}-${randomBytes(3).toString("hex")}`;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
