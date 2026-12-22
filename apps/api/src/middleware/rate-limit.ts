import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const handler = (message: string) => ({
  success: false,
  error: { code: "RATE_LIMITED", message },
});

const skip = () => env.NODE_ENV === "test";

/** Generous global ceiling per IP to blunt scraping and abuse. */
export const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip,
  message: handler("Too many requests. Please slow down."),
});

/** Strict limit for credential endpoints (brute-force protection). Successful logins are not counted. */
export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip,
  message: handler("Too many sign-in attempts. Please wait a few minutes and try again."),
});

/** Search is public and comparatively expensive. */
export const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip,
  message: handler("Too many searches. Please wait a moment."),
});
