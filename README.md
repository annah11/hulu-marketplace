# Mnalesh (ምናለሽ)

Mnalesh is an online marketplace for Ethiopia. Buyers search in **English, Amharic (ፊደል) or Latin-typed Amharic** and pay securely with **Chapa**. Approved sellers run their own shops, and administrators moderate the platform.

| | |
|---|---|
| **Buyers** | Multilingual search with suggestions and history, filters, product pages, wishlist, guest cart that merges on sign-in, checkout with an address book, Chapa payment, order tracking, cancellation, delivery confirmation, reviews, EN/አማ interface |
| **Sellers** | Shop application, product management with images, stock ledger, per-item fulfilment, sales dashboard |
| **Admins** | Stats and sales reports, users, seller approval, product moderation, categories, orders, payments and refunds, search vocabulary, platform settings, audit log |

## Stack

- **Monorepo:** Turborepo with npm workspaces.
- **Web:** Next.js 16, React 19, Tailwind CSS v4, TanStack Query, react-hook-form.
- **API:** Express 5, Prisma 6, PostgreSQL (`pg_trgm`), Zod validation shared with the web app, pino logging.
- **Payments:** Chapa (server-side verification, signed webhooks, refunds).
- **Bot:** Telegram catalogue search.

```
apps/web        Storefront, seller dashboard, admin console
apps/api        REST API  (/api/v1)
apps/bot        Telegram bot
packages/database     Prisma schema + migrations
packages/validators   Shared Zod schemas and constants
postman/        API collection + environments
docs/           Architecture, database, API, search, deployment docs
```

## Getting started

Requirements: Node 20.9 or later (22 recommended), npm 10, and Docker for the local database.

```sh
cp .env.example .env                        # local development values; no real secrets
cp apps/web/.env.example apps/web/.env.local
npm install                                  # also generates the Prisma client
npm run db:up                                # Postgres 17 on localhost:5435
npm run db:deploy                            # apply migrations
npm run db:seed                              # categories, synonyms, admin and demo shops
npm run dev                                  # web on :3000, API on :4000 (and the bot, if TELEGRAM_BOT_TOKEN is set)
```

**Demo accounts** (local seed only, never created in production unless `SEED_DEMO=1`):
- Admin: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`.
- Buyer: `buyer@mnalesh.local`.
- Sellers: `alem.fashion@mnalesh.local` and the other seeded shops.
- The buyer and seller demo accounts share the password `Mnalesh2026!`.

**Payments locally.** Without `CHAPA_SECRET_KEY`, everything works except paying, which returns 503 with a clear message. To test payments end to end, add a Chapa **test** secret key, and expose the API (for example with a tunnel) so Chapa can reach the webhook.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run every app in watch mode |
| `npm run lint` / `npm run check-types` | ESLint (zero warnings) and TypeScript across the monorepo |
| `npm test` | Unit and integration tests. The API tests need the Docker DB and use `mnalesh_test`. |
| `npm run test:e2e` | Playwright: builds the web app, starts the API against `mnalesh_e2e` and a **test-only** Chapa stub, then runs the buyer journey, payment failure, RBAC and mobile specs. First run `npx playwright install chromium` in `apps/web`. |
| `npm run build` | Production builds (Next.js, tsup) |
| `npm run db:migrate` | Create a migration (development) |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Seed the database |
| `npm run db:reset` | Reset the database (development only) |
| `npm run reindex -w @mnalesh/api` | Rebuild the search index |

**API collection:** `npx newman run postman/Mnalesh.postman_collection.json -e postman/Mnalesh.Local.postman_environment.json`. Set `adminPassword` in the environment first; it is left empty on purpose.

## Documentation

- [Project audit](docs/PROJECT_AUDIT.md) · [Feature comparison](docs/FEATURE_COMPARISON.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Architecture](docs/ARCHITECTURE.md) · [Database design](docs/DATABASE_DESIGN.md) · [API](docs/API_DOCUMENTATION.md) · [Search engine](docs/SEARCH_ENGINE.md)
- [Security review](docs/SECURITY.md)
- [Deployment plan](docs/DEPLOYMENT_PLAN.md): Vercel (web), Docker on Render (API), Neon (DB). **Not deployed yet.**

## Security

- Secrets are read only from environment variables, and `.env` files are git-ignored. `.env.example` holds only placeholders and local development values.
- Order amounts are always computed on the server. An order becomes PAID only after Chapa's verify API confirms the reference, amount and currency. Webhooks are HMAC-checked and idempotent.
- Role checks are enforced in the API for every protected route, with ownership checks in services.
- Access tokens live in memory. The refresh token is an httpOnly cookie (rotated, with reuse detection) and is never readable by page scripts.
