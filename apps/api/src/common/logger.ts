import pino from "pino";
import { env } from "../config/env";

/**
 * Structured logger. Credentials, tokens and payment secrets are redacted wherever they appear
 * in logged objects (request headers, bodies, error metadata).
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "mnalesh-api" },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["chapa-signature"]',
      'req.headers["x-chapa-signature"]',
      "res.headers['set-cookie']",
      "*.password",
      "*.passwordHash",
      "*.currentPassword",
      "*.newPassword",
      "*.refreshToken",
      "*.accessToken",
      "*.token",
      "*.secret",
      "*.bankAccountNumber",
    ],
    censor: "[redacted]",
  },
  ...(env.NODE_ENV === "development"
    ? { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } } }
    : {}),
});
