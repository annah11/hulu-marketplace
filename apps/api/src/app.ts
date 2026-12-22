import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import express, { Router, type Express } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { randomUUID } from "node:crypto";
import { db } from "@mnalesh/database";
import { BRAND } from "@mnalesh/validators";
import { corsOrigins, env } from "./config/env";
import { getServices } from "./container";
import { unauthorized } from "./common/errors";
import { ok } from "./common/http";
import { logger } from "./common/logger";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { globalLimiter } from "./middleware/rate-limit";
import { adminRouter } from "./modules/admin/admin.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { catalogRouter } from "./modules/catalog/catalog.routes";
import { cartRouter, ordersRouter, reviewsRouter, wishlistRouter } from "./modules/orders/orders.routes";
import { expireUnpaidOrders } from "./modules/orders/orders.service";
import { paymentsRouter } from "./modules/payments/payments.routes";
import { processVerification } from "./modules/payments/payments.service";
import { getSettings } from "./modules/platform/settings.service";
import { sellerRouter } from "./modules/sellers/sellers.routes";
import { usersRouter } from "./modules/users/users.routes";

export const API_VERSION = "1.0.0";

export function runExpirySweep() {
  return expireUnpaidOrders((txRef) => processVerification(txRef, "EXPIRY"));
}

function secretMatches(given: string | undefined, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY) app.set("trust proxy", 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers["x-request-id"] as string | undefined)?.slice(0, 64) || randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/health" },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    }),
  );
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(
    cors({
      // Explicit allow-list (never reflect arbitrary origins with credentials — GC defect B6).
      origin: (origin, cb) => cb(null, !origin || corsOrigins.includes(origin.replace(/\/$/, ""))),
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Mnalesh-Client", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id"],
      maxAge: 600,
    }),
  );
  app.use(
    express.json({
      limit: "256kb",
      // Keep the exact bytes for webhook HMAC verification.
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));
  app.use(cookieParser());

  // Health: liveness (process up) and readiness (database reachable).
  app.get("/health", (_req, res) => ok(res, { status: "ok", service: "mnalesh-api", version: API_VERSION }));
  app.get("/health/ready", async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      ok(res, { status: "ready", database: "ok", payments: getServices().payments.configured ? "configured" : "not_configured" });
    } catch {
      res.status(503).json({ success: false, error: { code: "NOT_READY", message: "Database unavailable" } });
    }
  });

  if (getServices().storage.name === "local") {
    app.use("/uploads", express.static(path.resolve(env.UPLOAD_DIR), { maxAge: "7d", fallthrough: false, dotfiles: "deny" }));
  }

  const v1 = Router();
  v1.use(globalLimiter);
  v1.get("/", (_req, res) => ok(res, { name: `${BRAND.name} API`, version: API_VERSION }));
  v1.get("/settings/public", async (_req, res) => {
    const s = await getSettings();
    ok(res, {
      deliveryFeeCents: s.deliveryFeeCents,
      freeDeliveryThresholdCents: s.freeDeliveryThresholdCents,
      announcementEn: s.announcementEn,
      announcementAm: s.announcementAm,
      supportEmail: s.supportEmail,
      supportPhone: s.supportPhone,
    });
  });
  v1.use("/auth", authRouter);
  v1.use("/users", usersRouter);
  v1.use("/", catalogRouter); // /categories, /products, /search/suggest, /sellers/:slug
  v1.use("/cart", cartRouter);
  v1.use("/wishlist", wishlistRouter);
  v1.use("/orders", ordersRouter);
  v1.use("/reviews", reviewsRouter);
  v1.use("/payments", paymentsRouter);
  v1.use("/seller", sellerRouter);
  v1.use("/admin", adminRouter);

  /** Scheduled maintenance (e.g. Render cron / GitHub Actions schedule). Protected by CRON_SECRET. */
  v1.post("/internal/cron/expire-orders", async (req, res) => {
    const given = req.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!secretMatches(given, env.CRON_SECRET)) throw unauthorized("Invalid cron secret");
    ok(res, await runExpirySweep());
  });

  app.use("/api/v1", v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
