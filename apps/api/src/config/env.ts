import { z } from "zod";

const bool = z
  .enum(["0", "1", "true", "false", ""])
  .optional()
  .transform((v) => v === "1" || v === "true");

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    API_PUBLIC_URL: z.url().default("http://localhost:4000"),
    WEB_APP_URL: z.url().default("http://localhost:3000"),
    CORS_ORIGINS: z.string().default("http://localhost:3000"),
    TRUST_PROXY: bool,
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(15 * 60),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

    CHAPA_SECRET_KEY: optionalString,
    CHAPA_WEBHOOK_SECRET: optionalString,
    CHAPA_BASE_URL: optionalUrl,
    ORDER_PAYMENT_TTL_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(30),
    CRON_SECRET: optionalString,

    STORAGE_DRIVER: z.enum(["local", "supabase"]).default("local"),
    UPLOAD_DIR: z.string().default("./uploads"),
    MAX_UPLOAD_MB: z.coerce.number().positive().max(20).default(5),
    SUPABASE_URL: optionalUrl,
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    SUPABASE_STORAGE_BUCKET: z.string().default("product-images"),

    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    MAIL_FROM: z.string().default("Mnalesh <no-reply@mnalesh.et>"),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    const require = (key: keyof typeof env, message: string) => {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message });
    };
    require("CHAPA_SECRET_KEY", "CHAPA_SECRET_KEY is required in production");
    require("CHAPA_WEBHOOK_SECRET", "CHAPA_WEBHOOK_SECRET is required in production");
    require("CRON_SECRET", "CRON_SECRET is required in production");
    if (env.STORAGE_DRIVER === "local") {
      ctx.addIssue({ code: "custom", path: ["STORAGE_DRIVER"], message: "Use STORAGE_DRIVER=supabase in production" });
    }
    if (env.JWT_ACCESS_SECRET.startsWith("change-me") || env.JWT_REFRESH_SECRET.startsWith("change-me")) {
      ctx.addIssue({ code: "custom", path: ["JWT_ACCESS_SECRET"], message: "Replace the development JWT secrets" });
    }
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === "supabase" && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)) {
      ctx.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for supabase storage" });
    }
  });

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
    // Logger depends on env, so report configuration errors directly.
    console.error(`Invalid environment configuration:\n${issues}`);
    throw new Error("Invalid environment configuration");
  }
  return parsed.data;
}

export const env = loadEnv();

export const corsOrigins = env.CORS_ORIGINS.split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

export const chapaBaseUrl = (env.CHAPA_BASE_URL ?? "https://api.chapa.co/v1").replace(/\/$/, "");
