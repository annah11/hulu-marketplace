import { db } from "@mnalesh/database";
import { env } from "./config/env";
import { logger } from "./common/logger";
import { createApp, runExpirySweep } from "./app";

const EXPIRY_SWEEP_INTERVAL_MS = 60_000;

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(`Mnalesh API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// On a long-running host the API expires unpaid orders itself; serverless hosts use the cron endpoint.
const sweep = setInterval(() => {
  runExpirySweep()
    .then((r) => r.expired > 0 && logger.info(r, "Expired unpaid orders"))
    .catch((err) => logger.error({ err }, "Expiry sweep failed"));
}, EXPIRY_SWEEP_INTERVAL_MS);
sweep.unref();

function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  clearInterval(sweep);
  server.close(() => {
    void db.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (err) => logger.error({ err }, "Unhandled promise rejection"));
