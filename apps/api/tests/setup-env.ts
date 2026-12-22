/**
 * Test environment. Integration tests run against TEST_DATABASE_URL (a dedicated database),
 * never the development database. Secrets here are throwaway values for tests only.
 */
import { existsSync } from "node:fs";
import path from "node:path";

const rootEnv = path.resolve(import.meta.dirname, "../../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

process.env.NODE_ENV = "test";
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.DIRECT_DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-test-access-secret-0001";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-test-refresh-secret-01";
process.env.CRON_SECRET = "test-cron-secret";
process.env.LOG_LEVEL = "silent";
process.env.STORAGE_DRIVER = "local";
process.env.UPLOAD_DIR = "./uploads-test";
process.env.CHAPA_WEBHOOK_SECRET = "test-webhook-secret";
process.env.API_PUBLIC_URL = "http://localhost:4000";
process.env.WEB_APP_URL = "http://localhost:3000";
process.env.CORS_ORIGINS = "http://localhost:3000";
