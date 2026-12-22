# Database Design

PostgreSQL 15 or later (developed on 17). The ORM is Prisma 6, the schema is [`packages/database/prisma/schema.prisma`](../packages/database/prisma/schema.prisma), and migrations live in `packages/database/prisma/migrations`.

## Principles

- **Money** is stored as integers in santim (`*Cents` columns; 1 ETB = 100 santim) and never as floats.
- **IDs** are `cuid()` strings. Orders also have a human-readable unique `orderNumber`.
- **History is immutable.** `OrderItem` snapshots the product name, unit price and seller at checkout. Products that have been ordered are soft-deleted (`deletedAt`) or archived, never removed. Payments and orders use `onDelete: Restrict`.
- **The database enforces invariants itself** through CHECK constraints in the init migration:
  - stock ≥ 0
  - price > 0
  - compare-at price > price
  - quantity > 0
  - `lineTotal = unitPrice × quantity`
  - `total = subtotal + deliveryFee`
  - payment amount > 0
  - 0 ≤ refunded ≤ amount
- **Deleting an account** anonymises the user (the email becomes `deleted-<id>@deleted.mnalesh.invalid`, the account is disabled) and removes addresses, cart, wishlist and sessions. Orders stay intact for accounting.

## Entities

| Model | Purpose | Key constraints and indexes |
|---|---|---|
| `User` | Buyers, sellers, admins (`role`, `status`, `preferredLanguage`) | `email` unique; `role`; `createdAt` |
| `RefreshToken` | Hashed, rotating refresh tokens grouped by `familyId` (reuse detection) | `tokenHash` unique; `userId`; `familyId` |
| `Address` | Buyer address book (full name, phone, city, sub-city, line 1, notes, default flag) | `userId` |
| `SellerProfile` | Shop: name, slug, contact, optional TIN and bank details for future payouts, status (PENDING / APPROVED / REJECTED / SUSPENDED) | `userId` unique; `slug` unique; `status` |
| `Category` | Two-level tree with EN/AM names and search aliases | `slug` unique; `parentId`; `(isActive, sortOrder)` |
| `Product` | Listing with EN/AM name and description, keywords, `searchAliases`, `stock`, rating and sales aggregates, `normalizedSearchText` | `slug` unique; `(status, deletedAt, categoryId)`; `(sellerId, status)`; `priceCents`; `createdAt`; **GIN trigram** on `normalizedSearchText` |
| `ProductImage` | Ordered images (storage key and URL) | `(productId, sortOrder)` |
| `StockMovement` | Inventory ledger: `INITIAL`, `MANUAL_ADJUSTMENT`, `ORDER_RESERVED`, `ORDER_RELEASED` (signed delta and resulting stock) | `(productId, createdAt)` |
| `Cart` / `CartItem` | One server cart per user | `Cart.userId` unique; `(cartId, productId)` unique |
| `WishlistItem` | Saved products | `(userId, productId)` unique |
| `Order` | Totals, address snapshot, status, `paymentDueAt` | `orderNumber` unique; `(buyerId, createdAt)`; `(status, paymentDueAt)` for the expiry sweep |
| `OrderItem` | Per-seller line with `fulfillmentStatus` | `orderId`; `(sellerId, fulfillmentStatus)`; `productId` |
| `Payment` | One row per Chapa attempt: amount, currency, status, `refundedCents`, `requiresRefund` | `txRef` unique; `(orderId, status)`; `(status, createdAt)`; `requiresRefund` |
| `PaymentEvent` | Append-only log of every initialize, webhook, callback, verify, refund and expiry event | `dedupeKey` unique (webhook idempotency); `txRef`; `createdAt` |
| `Review` | One review per purchased order item | `orderItemId` unique; `(productId, userId)` unique; `(productId, createdAt)` |
| `SearchSynonym` | Admin-managed synonym groups merged with the base dictionary | `term` unique |
| `PlatformSetting` | Key/value settings (delivery fee, free-delivery threshold, announcements, support contacts) | `key` primary |
| `AuditLog` | Admin actions (actor, action, entity, before/after) | `(entityType, entityId)`; `createdAt` |

## Relationships

```
User 1─1 SellerProfile 1─* Product *─1 Category (self-tree)
User 1─* Address, RefreshToken, WishlistItem, Review, Order
User 1─1 Cart 1─* CartItem *─1 Product
Order 1─* OrderItem *─1 Product, *─1 SellerProfile
Order 1─* Payment 1─* PaymentEvent
Product 1─* ProductImage, StockMovement, Review
```

## Transactions and concurrency

- **Checkout** runs in one transaction. Each line is reserved with a conditional decrement (`… AND p.stock >= quantity`), and a line that cannot be reserved aborts with `409 INSUFFICIENT_STOCK`. The transaction also creates the order and items, writes `ORDER_RESERVED` stock movements and clears the cart. Prices come from the database, never from the client.
- **Applying a payment** claims the row with a conditional update (only while it is not already `SUCCESS` or `REFUNDED`), then moves the order out of `PENDING_PAYMENT` the same way. If the order was already cancelled or expired, the payment is flagged `requiresRefund`. Because each step is a conditional claim, concurrent webhook and verify calls apply a payment exactly once. The same claim-then-act pattern guards cancellation and seller fulfilment changes, and returns `409` when another actor changed the row first.
- **Cancellation, expiry and refunds** restore stock in the same transaction that changes the status, and write `ORDER_RELEASED` movements.
- **Seller stock edits** use a delta endpoint (`PATCH /seller/products/:id/stock`) with a reason, so the ledger always explains the current stock.

## Search columns

`Product.normalizedSearchText` holds every searchable token in three forms: the folded Ge'ez text, a Latin phonetic key and a consonant skeleton. It is rebuilt whenever a product or category changes, and in full with `npm run reindex` or `POST /admin/search/reindex`. The `pg_trgm` extension and its GIN index (`product_search_trgm_idx`) find candidates quickly. See [SEARCH_ENGINE.md](SEARCH_ENGINE.md).

## Migrations

| Task | Command |
|---|---|
| Create a migration (development) | `npm run db:migrate` (`prisma migrate dev`) |
| Apply migrations (CI, staging, production) | `npm run db:deploy`, or in the API image `npm run migrate:deploy`. This is the Render `preDeployCommand`. |
| Status | `npm run migrate:status --workspace @mnalesh/database` |
| Seed | `npm run db:seed` (categories, synonyms and the admin from `SEED_ADMIN_*`; demo shops only outside production unless `SEED_DEMO=1`) |

Prisma uses `DATABASE_URL` at runtime, which can be a pooled connection (for Neon, the `-pooler` host with `?pgbouncer=true&connection_limit=5`). Migrations use `DIRECT_DATABASE_URL`, a direct non-pooled connection.

Migrations are forward-only in production. Roll back by deploying a new migration that reverses the change. Never run `migrate reset` or `migrate dev` against production.

## Backup and recovery

| Concern | Recommendation |
|---|---|
| Point-in-time recovery | Use a managed Postgres with PITR (Neon: history retention of 7 days or more on a paid plan; Render Postgres and Supabase also offer PITR). |
| Logical backups | A nightly `pg_dump --format=custom --no-owner "$DIRECT_DATABASE_URL"`, uploaded to separate object storage with 30-day retention and encryption at rest. |
| Before every migration | Take a manual snapshot (a Neon branch, or `pg_dump`) and keep it until the release is verified. |
| Restore drills | Restore the latest dump into a scratch database each quarter (`pg_restore --clean --no-owner -d <scratch>`), run `prisma migrate status` and spot-check orders and payments. |
| Product images | Stored in Supabase Storage, which is outside the database. Enable bucket versioning or a periodic copy. |
| Payment reconciliation | `PaymentEvent` and Chapa's dashboard are independent records. After a restore, re-verify recent `PENDING` payments (`GET /payments/verify/:txRef`, or let the expiry sweep do it). |

## Local databases

`docker compose up -d db` starts Postgres 17 on host port **5435**. The container creates `mnalesh` (development), and `scripts/db-init.sql` adds `mnalesh_test` (integration tests) and `mnalesh_e2e` (Playwright). The init migration enables `pg_trgm` in each database. The credentials in `docker-compose.yml` and `.env.example` are local development values only.
