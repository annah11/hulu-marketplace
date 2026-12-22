# Security Review

Scope: `apps/api`, `apps/web`, `apps/bot`, the shared packages and the deployment artefacts. Reviewed on 2026-12-22 on branch `mnalesh`.

## Controls in place

| Area | Control | Where |
|---|---|---|
| Secrets | Read only from the environment and validated at boot. Production refuses to start without Chapa keys, `CRON_SECRET` and Supabase storage. Only `.env.example` files are tracked; a scan of tracked files found no keys or tokens. | `apps/api/src/config/env.ts`, `.gitignore` |
| Passwords | bcrypt with cost 12. A dummy hash equalises login timing for unknown emails. A password must be at least 8 characters and contain letters and digits. | `modules/auth/auth.service.ts` |
| Sessions | 15-minute JWT access tokens, kept in memory in the browser. Refresh tokens are opaque, stored as hashes, rotated on every use, and grouped into families: a replayed token revokes its family. Changing the password revokes every session. | `modules/auth` |
| Cookies | The refresh cookie is `httpOnly`, `Secure` and `SameSite=None` in production, with path `/api/v1/auth`. Cookie-based refresh and logout require the `X-Mnalesh-Client` header, which forces a CORS preflight. | `auth.routes.ts` |
| CORS | An explicit origin allow-list (origins are never reflected) with credentials. | `app.ts` |
| Authorisation | `authenticate` and `requireRole` on routers. Ownership is checked in services: other users' orders return 404, not 403. Seller routes require an approved profile. Admins cannot demote or suspend themselves. | `middleware/auth.ts`, services |
| Input | Every body and query is parsed with Zod (shared with the web app). JSON and form bodies are limited to 256 kB. Uploads are checked by magic bytes (JPEG/PNG/WebP), with size limits, and the client's MIME type is ignored. | `common/http.ts`, `middleware/upload.ts` |
| SQL | Prisma queries. The raw search SQL uses tagged templates (parameterised), and `ILIKE` patterns are escaped. | `modules/search/search.service.ts` |
| Payments | The amount comes from the database. The order becomes PAID only after Chapa's verify API matches reference, amount and currency. The webhook is checked with HMAC-SHA256 (constant-time comparison), de-duplicated, and re-verified with Chapa. Redirects and callbacks never set state. Late successes are flagged for refund. | `modules/payments` |
| Abuse | Rate limits: global, auth (20 per 15 min) and search (120 per min). The cron endpoint is protected by a constant-time Bearer secret comparison. | `middleware/rate-limit.ts`, `app.ts` |
| Errors and logs | Responses carry only a generic message and code with a request ID, never stack traces. pino redacts authorisation headers, cookies, Chapa signatures and password or token fields. | `middleware/error-handler.ts`, `common/logger.ts` |
| Headers | API: helmet. Web: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and the `X-Powered-By` header removed. | `app.ts`, `next.config.js` |
| Web | No secrets in client bundles (only `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL`). React escapes all output. The post-login redirect only accepts same-site relative paths (`safeNext`). | `apps/web/lib` |
| Bot | All interpolated text is HTML-escaped. It uses public endpoints only. | `apps/bot/src/catalog.ts` |
| Containers | The API image runs as the non-root `node` user, contains no secrets, and `.dockerignore` excludes `.env*`. | `apps/api/Dockerfile` |
| Test doubles | The Chapa stub (`apps/web/e2e/chapa-stub.mjs`) and the API's fake gateway exist only in test code and are wired in only by test configuration. | |

## Dependency audit (`npm audit`, 2026-12-22)

**Fixed in this review**
- `next` 16.1.5 → **16.5.3**. This resolves the critical advisories (RCE in the image optimiser and in `use cache`), along with the SSRF, proxy-bypass and cache-poisoning issues and the bundled `postcss` and `sharp` advisories.
- `nodemailer` 7 → **10.6.10**. This fixes header and SMTP injection and the address-parser ReDoS issues.
- `npm audit fix` applied the non-breaking transitive fixes.

All suites pass after the upgrades: lint, type checks, unit and integration tests, build, and E2E.

**Remaining: 9 findings, 0 critical. Accepted with follow-ups.**

| Package | Severity | Exposure | Fix and plan |
|---|---|---|---|
| `prisma` CLI → `@prisma/config`, `effect`, `deepmerge-ts` | high | CLI only: `migrate deploy` and `generate` run in the release step on trusted schema files, with no request data. The runtime `@prisma/client` is not affected. | Requires Prisma 7 (a major upgrade with a driver-adapter migration). Schedule it as its own change. |
| `node-telegram-bot-api` → `@cypress/request`, `uuid`, `qs` | moderate | The bot only, as an outbound client to Telegram. The API and web are not affected. | Replace with a maintained Telegram client (for example grammY) in a follow-up. |
| `esbuild` | low | Its development server only, used by build tooling. Not shipped. | Picked up with the next tsup or vitest update. |

## Recommendations before go-live

1. Use different `JWT_*` secrets per environment, and rotate them by redeploying (which invalidates sessions).
2. Serve the web app and API from one registrable domain (`mnalesh.et` and `api.mnalesh.et`) so the refresh cookie is same-site.
3. Set `TRUST_PROXY=1` behind Render. For more than one API instance, move rate limits to a shared store (Redis or Upstash).
4. Enable Dependabot or Renovate. CI already fails on critical advisories (`npm audit --audit-level=critical --omit=dev`).
5. Add a Content-Security-Policy once the final image and analytics hosts are known.
6. Build email verification and password reset (P3.5) before opening public registration at scale.
7. Restrict Neon access to the Render egress, or require TLS (`sslmode=require`) and a strong password. Keep the Supabase service-role key server-side only.
