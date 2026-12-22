# Mnalesh Architecture

Mnalesh is an Ethiopian online marketplace. Buyers shop in English or Amharic and pay through Chapa. Approved sellers run shops. Administrators moderate the platform.

## Repository layout

```
apps/
  web/        Next.js 16 (App Router): storefront, seller dashboard, admin console
  api/        Express 5 REST API (/api/v1): every business rule lives here
  bot/        Telegram bot: catalogue search via the public API
packages/
  database/            Prisma schema, migrations, generated client (exports `db`)
  validators/          Zod schemas, enums and constants shared by the API and the web app
  eslint-config/       Shared ESLint flat configs
  typescript-config/   Shared tsconfig bases
postman/      API collection and Local / Staging / Production environments
docs/         The documentation set
```

Turborepo orchestrates `lint`, `check-types`, `test` and `build` across npm workspaces. Internal packages ship TypeScript source. Next.js transpiles `@mnalesh/validators`, and `tsup` bundles the `@mnalesh/*` packages into the API's `dist/`.

## Runtime topology

```
Browser ──HTTPS──▶ Vercel (apps/web, Next.js)
   │                   │ server components fetch public data (ISR 60 s on the home page)
   │                   ▼
   └──HTTPS (fetch, credentials: include)──▶ API (apps/api, Docker on Render)
                                               │        │           │
                                     Postgres (Neon)  Supabase   Chapa
                                     pg_trgm          Storage    initialize / verify /
                                                      (images)   refund ◀── webhook
Telegram ──▶ apps/bot ──▶ API (public endpoints only)
Render cron ──▶ POST /api/v1/internal/cron/expire-orders (Bearer CRON_SECRET)
```

## API (apps/api)

```
src/
  config/env.ts        Zod-validated environment; fails fast. Production requires Chapa keys,
                       CRON_SECRET and Supabase storage.
  common/              errors.ts (AppError helpers) · http.ts (response envelope ok/created,
                       parseBody/parseQuery with Zod, pagination) · logger.ts (pino, secrets
                       redacted) · slug.ts
  middleware/          auth (authenticate / optionalAuth / requireRole) · upload (multer,
                       magic-byte check) · rate-limit · error-handler (+ not-found)
  integrations/        chapa (HTTP client, webhook signature) · storage (local | supabase) ·
                       mail (SMTP, or log-only when unconfigured)
  modules/             one folder per feature: *.routes.ts (HTTP) and *.service.ts (logic, Prisma)
    auth  users  catalog (categories, products)  search  cart
    orders (checkout, orders, wishlist, reviews routes)  payments  sellers  admin
    platform (settings)
  database/            seed.ts (categories, synonyms, first admin; demo shops outside
                       production) · reindex.ts
  app.ts               app factory (used by the tests), request ids, CORS, health, the cron
                       endpoint and the expiry sweep
  main.ts              process entry: listen, one-minute sweep interval, graceful shutdown
```

**Conventions**
- Every response uses one envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? } }`.
- Routes validate input with the shared Zod schemas. Services throw `AppError`s, and the error handler maps them (plus Zod and Prisma errors) to HTTP codes. Stack traces never leave the server.
- RBAC is enforced on the server. `requireRole` guards whole routers (admin), and services check ownership: buyers see only their own orders and sellers only their own items. Seller routes also require an **approved** seller profile.
- Multi-step writes such as checkout, stock changes, payment application, refunds and cancellation run in Prisma transactions. Stock decrements are conditional (`stock >= qty`), so concurrent checkouts cannot oversell.
- Money is integer **santim** (1 ETB = 100 santim) in every column and calculation.

**Authentication**
- Access tokens are JWTs (15 minutes). Refresh tokens are opaque, stored hashed, rotated on every use, and grouped into families: replaying a used token revokes the whole family.
- Browsers send `X-Mnalesh-Client: web`. Their refresh token then lives only in an httpOnly cookie (`mnalesh_rt`, path `/api/v1/auth`) and never appears in a response body. The cookie is SameSite=Lax in development, and SameSite=None plus Secure in production, because web and API are on different origins. Cookie-authenticated auth calls require the custom `X-Mnalesh-Client` header, which forces a CORS preflight, so the CORS allow-list also blocks cross-site request forgery. Other clients (the bot, Postman, mobile) receive it in JSON.
- The web app keeps the access token in memory only. A single-flight refresh on a 401 retries the request once.

**Payments (Chapa)**: see also [API_DOCUMENTATION.md](API_DOCUMENTATION.md#payments).
1. `POST /payments/initialize` takes the amount from the order row, never from the client, and creates a `Payment` with a unique `tx_ref` (`MNL-<order>-<random>`). Earlier pending attempts are re-verified first, so a buyer is never charged twice.
2. The buyer pays on Chapa's hosted page.
3. A webhook (HMAC-SHA256 checked against `CHAPA_WEBHOOK_SECRET`), the callback URL, the return page and the expiry job all call `processVerification`. It asks Chapa's verify API and marks the order **PAID** only if status is `success` **and** reference, currency and amount match. A redirect alone never marks an order paid.
4. Every delivery is logged in `PaymentEvent`. Duplicate webhooks are de-duplicated. A payment that succeeds after its order was cancelled or expired is flagged `requiresRefund` for an administrator.
5. Refunds (full or partial) go through Chapa's refund API. A full refund cancels unshipped items and restores their stock.

**Order lifecycle**: `PENDING_PAYMENT → PAID → PROCESSING → SHIPPED → DELIVERED`, with `CANCELLED` and `REFUNDED` as exits. Each seller advances their own items (`OrderItem.fulfillmentStatus`), and the order status is derived from all its items. Unpaid orders expire after `ORDER_PAYMENT_TTL_MINUTES` (default 30): a payment still pending is verified one last time, then reserved stock is released. The sweep runs in-process every minute and from the protected cron endpoint.

## Web (apps/web)

- **Routing:** `app/(shop)` holds the buyer storefront and auth pages. `app/seller/*` is the seller dashboard and `app/admin/*` the admin console; both use client-side role gates, while the API stays the real authority.
- **Data:** TanStack Query handles client data. Server components use `serverGet` for public pages (SEO metadata, JSON-LD, sitemap). Forms use react-hook-form with `zodResolver` and the same schemas as the API, and server field errors are mapped back onto the inputs.
- **State:** the auth context (in-memory token, session restored on load) and the cart context. The guest cart lives in localStorage and merges into the server cart on sign-in.
- **i18n:** English and Amharic dictionaries for the storefront and seller UI. The language is stored in localStorage and sets `<html lang>`. Product data carries `name`/`nameAm` and `description`/`descriptionAm`. The admin console is English-only.
- **Design system:** Tailwind v4 `@theme` tokens (primary `#E8622A`). Plus Jakarta Sans and Noto Sans Ethiopic fonts. UI primitives live in `components/ui`.
- **Every data view** has loading skeletons, empty states and error states with retry.
- **Security headers** (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) are set in `next.config.js`; the API uses helmet. No secrets reach the client: only `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL`.

## Telegram bot (apps/bot)

The bot is a long-polling bot (`node-telegram-bot-api`) with `/start`, `/help`, `/search <query>` (plain text also searches), `/categories` and `/health`. It calls only public endpoints, escapes all HTML, and links to the web app. It is optional: without `TELEGRAM_BOT_TOKEN` it exits with a clear message.

## Testing strategy

| Layer | Tool | Scope |
|---|---|---|
| API unit | Vitest | Ethiopic transliteration, normalisation, ranking tiers |
| API integration | Vitest + Supertest + real Postgres (`mnalesh_test`) | Every module, RBAC, checkout and stock races, payments with a fake Chapa gateway (signatures, mismatches, duplicates, refunds) |
| Web | Vitest + Testing Library (jsdom) | UI primitives, API client refresh logic, forms, search box, cart merge |
| E2E | Playwright: real Next build, real API, Postgres (`mnalesh_e2e`), **test-only** Chapa stub | Full buyer journey, failed or cancelled payment, forged references, RBAC in UI and API, mobile layout |
| Contract | Postman / Newman | 86 requests across 12 folders |

The Chapa stub (`apps/web/e2e/chapa-stub.mjs`) and the fake gateway in the API tests exist only in test code. Production always talks to Chapa.
