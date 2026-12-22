# Deployment Plan

> **Status: not deployed.** Nothing in this repository has been deployed to staging or production. Deploying needs the owner's Vercel, Render (or another container host), Neon, Supabase and Chapa accounts, plus explicit authorization. The artefacts below were built and checked locally (see [Verified locally](#verified-locally)). Their first real run on each platform still has to be watched and confirmed.

## Target topology

| Component | Platform | Why |
|---|---|---|
| Web (`apps/web`) | **Vercel** | Native Next.js 16 support (ISR, image and edge caching, preview deployments per branch) |
| API (`apps/api`) | **Render web service (Docker)**, Frankfurt region | A long-running Node process: in-process expiry sweep, multipart uploads, steady Postgres pool, in-memory rate limits. Docker keeps it portable to Fly.io, Railway, Cloud Run or a VPS. |
| Database | **Neon Postgres** (any managed Postgres 15+ with `pg_trgm` works) | Pooled and direct URLs, branching for previews, point-in-time recovery |
| Images | **Supabase Storage** (bucket `product-images`, public read) | Already implemented as `STORAGE_DRIVER=supabase` |
| Payments | **Chapa** | Test keys for staging, live keys for production |
| Cron | **Render cron job** (`render.yaml`) | Calls the protected expiry endpoint every 10 minutes, as a backstop to the in-process sweep |
| Bot (optional) | Render background worker or any VPS | Long polling. Needs only `TELEGRAM_BOT_TOKEN` and `MNALESH_API_URL`. |

### Why not run the API on Vercel serverless?

It is possible, but it is not recommended without changes:
- `setInterval` expiry sweeps don't run in serverless functions. Vercel Cron would have to replace them.
- The in-memory rate limiter resets on every cold start, and each instance has its own counters, so it would need a shared store such as Redis or Upstash.
- Uploads are limited by the request body size of serverless functions (about 4.5 MB), and local disk is ephemeral.
- Every function instance opens its own Prisma connections, so a pooled `DATABASE_URL` is mandatory.

The Express app is a pure factory (`createApp()` in `apps/api/src/app.ts`), so moving to serverless later is a small adapter change. None of the code assumes a specific host.

**Recommended domains:** `mnalesh.et` for the web app and `api.mnalesh.et` for the API. Keeping both on one registrable domain makes the refresh cookie *same-site*. Safari and other browsers that block third-party cookies would otherwise log users out on every page load when the web app is on `*.vercel.app` and the API on `*.onrender.com`.

## Environment variables

Secrets are entered in each platform's dashboard. None are committed. `.env.example` documents every variable.

**API (Render)**

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon **pooled** URL (`…-pooler…/mnalesh?sslmode=require&pgbouncer=true&connection_limit=5`) |
| `DIRECT_DATABASE_URL` | Neon **direct** URL, used by migrations |
| `API_PUBLIC_URL` | `https://api.mnalesh.et` |
| `WEB_APP_URL` | `https://mnalesh.et` |
| `CORS_ORIGINS` | `https://mnalesh.et` (comma-separated; add the preview domain for staging) |
| `TRUST_PROXY` | `1`, behind Render's proxy, so rate limits use the client IP |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | 32 or more random characters each. Use different values per environment; `render.yaml` generates them. |
| `CRON_SECRET` | Random value, shared with the cron job |
| `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET` | From the Chapa dashboard |
| `STORAGE_DRIVER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | `supabase`, then the project values (the service-role key stays server-side only) |
| `SMTP_*`, `MAIL_FROM` | Optional. Without them, mail is only logged. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Used once for the first seed, then removed |

The API validates its configuration at boot and **refuses to start** in production without the Chapa keys, `CRON_SECRET` and Supabase storage.

**Web (Vercel)**

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://api.mnalesh.et` (inlined at build time, so rebuild after changing it) |
| `NEXT_PUBLIC_SITE_URL` | `https://mnalesh.et` (canonical URLs, sitemap, Open Graph) |

## Step-by-step: first deployment

1. **Database (Neon).** Create the project `mnalesh` in region `aws-eu-central-1` (Frankfurt). Copy the pooled and direct connection strings.
2. **Storage (Supabase).** Create the public bucket `product-images` and copy the URL and service-role key.
3. **API (Render).**
   1. New → Blueprint → select the repository; Render reads `render.yaml`.
   2. Fill in every variable marked `sync: false`.
   3. The first deploy builds `apps/api/Dockerfile`. `preDeployCommand: npm run migrate:deploy` applies migrations before traffic switches. Render health-checks `/health/ready`.
   4. Seed once from a Render shell: `SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… npm run seed`. This creates categories, synonyms and the admin, with no demo data in production. Afterwards, remove the seed variables and change the admin password in the app.
   5. Add the custom domain `api.mnalesh.et`.
4. **Web (Vercel).**
   1. Import the repository and set **Root Directory = `apps/web`**. `apps/web/vercel.json` installs from the monorepo root and builds with `turbo run build --filter=@mnalesh/web`.
   2. Set both `NEXT_PUBLIC_*` variables for Production and Preview, then add the domain `mnalesh.et`.
5. **Chapa.**
   1. Set the webhook URL to `https://api.mnalesh.et/api/v1/payments/chapa/webhook`, using the same secret as `CHAPA_WEBHOOK_SECRET`.
   2. Run a test-mode payment against staging before switching to the live key.
6. **Cron.** The `mnalesh-expire-orders` cron job in `render.yaml` needs `API_PUBLIC_URL` and the same `CRON_SECRET`.
7. **Smoke test** (see [Post-deploy verification](#post-deploy-verification)).

**Staging** follows the same steps on a separate Neon branch or database, a separate Render service, a Vercel preview or staging domain, and **Chapa test keys**. The Postman `Staging` environment targets it.

## CI/CD

`.github/workflows/ci.yml` runs on pushes to `main` and `mnalesh` and on pull requests:
- **verify:** `npm ci` → create the e2e DB → `prisma migrate deploy` (Postgres 17 service) → `lint` → `check-types` → `test` (unit plus integration against real Postgres) → `build` → Playwright E2E against a test-only Chapa stub, uploading the report on failure.
- **docker:** builds `apps/api/Dockerfile` without pushing.

Deployment is triggered by the platforms, not by CI. Vercel deploys on push. `render.yaml` sets `autoDeploy: false`, so the API is promoted deliberately from the Render dashboard after CI is green. Turn on auto-deploy only once a staging environment is in place.

## Releases and rollback

- **Web:** Vercel → Deployments → *Promote* or *Instant Rollback*.
- **API:** Render → Events → *Rollback* to a previous image. Migrations are forward-only, so make every migration backward-compatible: add columns as nullable or with defaults first, then remove old ones in a later release. That way the previous image still runs against the new schema.
- **Database:** snapshot before each migration (a Neon branch or `pg_dump`). See [DATABASE_DESIGN.md](DATABASE_DESIGN.md#backup-and-recovery).

## Post-deploy verification

1. `GET https://api.mnalesh.et/health` → `{"status":"ok"}`, and `/health/ready` → `database: ok, payments: configured`.
2. Run the Postman collection against the environment: `npx newman run postman/Mnalesh.postman_collection.json -e postman/Mnalesh.Staging.postman_environment.json`, after filling in that environment's credentials locally.
3. In a browser:
   1. Register, search `ጫማ` and `chama`, add to cart, check out.
   2. Pay with a Chapa **test** card. Confirm the order turns PAID through the webhook, and check `PaymentEvent` in Admin → Orders.
   3. Cancel a second payment on Chapa and confirm the order stays unpaid.
4. Confirm the cron run logs `200 {"expired":…}` in Render.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| API exits at boot with `Invalid environment configuration` | The log names the variable. Production needs `CHAPA_*`, `CRON_SECRET` and Supabase storage. |
| `/health/ready` returns 503 | `DATABASE_URL` is wrong, the Neon project is suspended, or `sslmode=require` is missing |
| `prisma migrate deploy` hangs or fails with P1001/P1017 | It is using the pooled URL. Set `DIRECT_DATABASE_URL` to the direct (non-pooler) host. |
| `prepared statement "s0" already exists` | The pooled URL is missing `pgbouncer=true` |
| Browser shows CORS errors | `CORS_ORIGINS` must exactly match the web origin (scheme and host, no trailing slash) |
| Users are logged out on refresh (especially Safari) | Third-party cookie blocking. Put the web app and API on the same registrable domain, and confirm the API runs with `NODE_ENV=production` so the cookie is `Secure; SameSite=None`. |
| Every request is rate-limited from one IP | `TRUST_PROXY` is not `1` behind Render's proxy |
| Order stays `PENDING_PAYMENT` after paying | The webhook URL or secret doesn't match. The API logs `Rejected Chapa webhook: invalid signature`, and `PaymentEvent` rows with outcome `rejected_signature` are stored unlinked, so forged posts can't touch a payment. The return page also verifies, so check that `API_PUBLIC_URL` is reachable by Chapa. |
| `requiresRefund` payments appear | A buyer paid after the order expired or was cancelled. Refund from Admin → Payments. |
| Images fail to upload | The Supabase bucket is missing or not public, or the service-role key is wrong. The size limit is `MAX_UPLOAD_MB`. |
| Web build calls `localhost:4000` | `NEXT_PUBLIC_API_URL` was missing at build time. Set it and redeploy. |
| `next build` fails with `Cannot read properties of null (reading 'useState')` | `NODE_ENV` is set to `development` in the build environment. Don't set `NODE_ENV` on Vercel. |

## Verified locally

| Check | Result |
|---|---|
| `docker build -f apps/api/Dockerfile .` | Builds (about 494 MB, Node 22 bookworm-slim, runs as the non-root `node` user) |
| `npm run migrate:deploy` inside the image against an empty Postgres | All migrations applied |
| Container with `NODE_ENV=production` | Boots; `/health`, `/health/ready` (`database: ok`) and `/api/v1/categories` respond; the Docker `HEALTHCHECK` reports healthy |
| `npm run seed` inside the image (production) | 10 categories and the admin created, no demo data |
| The `render.yaml` cron command run against the container | 200 with the right secret; 401 and exit code 1 with a wrong one |
| `.github/workflows/ci.yml` | Passes `actionlint` |
| `render.yaml`, `vercel.json` | Parse as valid YAML and JSON. Not validated by Render or Vercel themselves; that needs the accounts. |

Not verified: an actual Render or Vercel build, Neon connectivity, Supabase uploads, live Chapa payments, the GitHub Actions run (the repository has not been pushed).
