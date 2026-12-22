# Implementation Plan

Status markers are updated as work completes: ✅ done · 🟡 partial · ⛔ blocked · ⬜ not started.

## P0 — Critical functionality and architecture

| # | Task | Status |
|---|---|---|
| P0.1 | Rebrand repository to Mnalesh: package names, README, env names. Remove `apps/docs` and the template UI. | ✅ |
| P0.2 | Root `.env.example`. Typed env loading with Zod in the API, failing fast on bad config. | ✅ |
| P0.3 | Prisma schema for all entities, baseline migration, `pg_trgm` and `unaccent`-free search columns, indexes. | ✅ |
| P0.4 | API skeleton: config, logger (pino, redacting secrets), request id, helmet, CORS allow-list, rate limiting, central error handler, consistent `{ success, data, error, meta }` envelope, `/health` + `/health/ready`. | ✅ |
| P0.5 | Auth: register, login, refresh (rotation + reuse detection), logout, me, change password. bcrypt. JWT. | ✅ |
| P0.6 | RBAC middleware enforced on every protected route. Ownership checks in services. | ✅ |
| P0.7 | Shared `@mnalesh/validators` (Zod) used by both API and web. | ✅ |

## P1 — Core marketplace

| # | Task | Status |
|---|---|---|
| P1.1 | Categories (public list, admin CRUD) | ✅ |
| P1.2 | Seller application, profile, admin approval | ✅ |
| P1.3 | Products CRUD (seller), image upload (local / Supabase drivers, magic-byte validation), public listing and detail | ✅ |
| P1.4 | Multilingual search engine + suggestions + tests + `SEARCH_ENGINE.md` | ✅ |
| P1.5 | Cart (server) + guest cart merge | ✅ |
| P1.6 | Checkout (atomic stock reservation, server pricing, address) | ✅ |
| P1.7 | Orders: buyer history and detail, cancel, seller item fulfilment state machine, delivery confirmation | ✅ |
| P1.8 | Wishlist, reviews | ✅ |
| P1.9 | Seller dashboard stats, inventory movements | ✅ |
| P1.10 | Admin: stats, users, sellers, product moderation, orders, payments, synonyms, settings | ✅ |
| P1.11 | Web app: design system, layouts (buyer / seller / admin), all pages wired to the real API | ✅ |

## P2 — Integrations and deployment

| # | Task | Status |
|---|---|---|
| P2.1 | Chapa initialize, verify, webhook (HMAC), idempotency, events log, refunds | ✅ |
| P2.2 | Expiry sweep for unpaid orders (in-process interval + protected cron endpoint) | ✅ |
| P2.3 | Postman collection + Local / Staging / Production environments | ✅ |
| P2.4 | Vercel config (web), Dockerfile + `render.yaml` (API), Neon setup docs | ✅ |
| P2.5 | GitHub Actions CI (lint, typecheck, test, build) | ✅ |
| P2.6 | Telegram bot `/search` | ✅ |
| P2.7 | Actual production deployment | ⛔ Requires the owner's Vercel / Render / Neon / Chapa accounts and explicit authorization. |

## P3 — Polish and future work

| # | Task | Status |
|---|---|---|
| P3.1 | Escrow hold/release and dispute workflow (from GC) | ⬜ |
| P3.2 | Automated seller payouts via Chapa Transfers, with a ledger that prevents GC defect B2 | ⬜ |
| P3.3 | In-app notifications and realtime updates | ⬜ |
| P3.4 | Image / AI search (requires an embedding service) | ⬜ |
| P3.5 | Email verification and password-reset emails (SMTP adapter exists; flows not built) | ⬜ |
| P3.6 | Image CDN transforms, ISR caching for catalogue pages | ⬜ |
