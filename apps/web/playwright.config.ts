import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end suite: real Next.js build + real API + real Postgres (mnalesh_e2e) + a local
 * Chapa stub (e2e/chapa-stub.mjs). Ports are offset from the dev servers so both can run.
 */
const root = path.resolve(here, "../..");
try {
  process.loadEnvFile(path.join(root, ".env"));
} catch {
  // CI provides the variables directly.
}

const WEB = 3100;
const API = 4100;
const STUB = 4400;
const WEBHOOK_SECRET = "e2e-webhook-secret";
const e2eDb = process.env.E2E_DATABASE_URL ?? "";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${WEB}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    // `channel: "chromium"` runs the full Chromium build in new headless mode.
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chromium" }, testIgnore: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chromium" }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "node e2e/chapa-stub.mjs",
      url: `http://localhost:${STUB}/health`,
      reuseExistingServer: false,
      env: { CHAPA_STUB_PORT: String(STUB), CHAPA_WEBHOOK_SECRET: WEBHOOK_SECRET, CHAPA_STUB_WEBHOOK_URL: `http://localhost:${API}/api/v1/payments/chapa/webhook` },
    },
    {
      command: "npx tsx src/main.ts",
      cwd: path.join(root, "apps/api"),
      url: `http://localhost:${API}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...(process.env as Record<string, string>),
        NODE_ENV: "test",
        PORT: String(API),
        DATABASE_URL: e2eDb,
        DIRECT_DATABASE_URL: e2eDb,
        API_PUBLIC_URL: `http://localhost:${API}`,
        WEB_APP_URL: `http://localhost:${WEB}`,
        CORS_ORIGINS: `http://localhost:${WEB}`,
        CHAPA_BASE_URL: `http://localhost:${STUB}`,
        CHAPA_SECRET_KEY: "CHASECK_TEST-e2e-not-a-real-key",
        CHAPA_WEBHOOK_SECRET: WEBHOOK_SECRET,
        UPLOAD_DIR: "./uploads-e2e",
        LOG_LEVEL: "warn",
      },
    },
    {
      command: `npx next build && npx next start --port ${WEB}`,
      url: `http://localhost:${WEB}`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { NODE_ENV: "production", NEXT_DIST_DIR: ".next-e2e", NEXT_PUBLIC_API_URL: `http://localhost:${API}`, NEXT_PUBLIC_SITE_URL: `http://localhost:${WEB}`, NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});
