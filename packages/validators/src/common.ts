import { z } from "zod";

/** Ethiopian mobile numbers: 09xxxxxxxx, 07xxxxxxxx, or +2519xxxxxxxx / +2517xxxxxxxx. */
export const ETHIOPIAN_PHONE_REGEX = /^(?:\+251|0)[79]\d{8}$/;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const idSchema = z.string().min(1).max(64);

export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(ETHIOPIAN_PHONE_REGEX, "Enter a valid Ethiopian phone number (e.g. 0911234567)"));

export const optionalPhoneSchema = z
  .union([phoneSchema, z.literal("")])
  .optional()
  .transform((v) => (v ? v : undefined));

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Password must contain letters and numbers");

/** Trimmed string; empty becomes undefined. Useful for optional form fields. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const requiredText = (min: number, max: number, label = "This field") =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Money in ETB as entered by humans (e.g. "1250.50") → integer santim. */
export const etbToCentsSchema = z.coerce
  .number({ error: "Enter a valid amount" })
  .nonnegative("Amount cannot be negative")
  .max(100_000_000, "Amount is too large")
  .transform((v) => Math.round(v * 100));

export const languageSchema = z.enum(["EN", "AM"]);

/** Parse array fields that may arrive as JSON, comma-separated text, or arrays (multipart forms). */
export const stringListSchema = (maxItems: number, maxLen = 60) =>
  z
    .preprocess((val) => {
      if (val === undefined || val === null || val === "") return [];
      if (Array.isArray(val)) return val;
      if (typeof val === "string") {
        const t = val.trim();
        if (t.startsWith("[")) {
          try {
            return JSON.parse(t) as unknown;
          } catch {
            return [t];
          }
        }
        return t.split(",");
      }
      return val;
    }, z.array(z.string().trim().max(maxLen)).max(maxItems))
    .transform((arr) => [...new Set(arr.filter(Boolean))]);
