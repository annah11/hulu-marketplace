# Feature Comparison — Hulu (A) vs GC reference (B) vs Mnalesh decision

Evidence for every A and B cell is in [PROJECT_AUDIT.md](PROJECT_AUDIT.md).

| Feature | Existing Hulu (A) | GC Reference (B) | Mnalesh Decision |
|---|---|---|---|
| Authentication | None. `User` has no credentials. | Better Auth: email/password with mandatory email verification, Google OAuth, cookie sessions (`SameSite=None` in prod for cross-site). | **JWT access token (15 min) + rotating refresh token** stored hashed in DB. Passwords hashed with bcrypt (cost 12). One scheme serves the web app, Postman and the Telegram bot, with no cross-site cookie dependency. Login rate-limited. |
| User profiles | `User(email, role)` | `user` + phone, Telegram username, preferred language | `User` + `Profile`-style fields on User (name, phone, telegram, preferredLanguage, avatar). Profile page as in Reference C. |
| Roles | `UserRole` enum BUYER/SELLER/ADMIN | Free-text role; grants buyer ⊂ seller ⊂ admin; sign-up clamps role | **Prisma enum** BUYER/SELLER/ADMIN. Sign-up can only produce BUYER. Selling is unlocked by **seller application → admin approval**, which changes the role to SELLER. Admins come only from the seed or another admin. |
| Sellers | None | `seller_profiles` + KYC + admin verification; Telegram channel required | `SellerProfile` (shop name, slug, phone, city, description, TIN/FAN optional, bank details optional, status PENDING/APPROVED/REJECTED/SUSPENDED). Telegram optional. |
| Products | `Listing(title, description, priceCents)` | `products`: one image, free-text category, numeric price, stock, status, soft delete | `Product` with **integer `priceCents`** (kept from A), bilingual name and description, FK category, multiple `ProductImage`s, stock, status DRAFT/ACTIVE/ARCHIVED, soft delete, search fields. |
| Categories | None | `categories(name)`, not linked by FK | `Category` with `nameEn`, `nameAm`, `slug`, aliases, optional parent, **FK from Product**. Admin CRUD. |
| Search | None | `ILIKE %q%` on name; image search via external AI service | **Multilingual engine**: Unicode NFC, Ge'ez→Latin transliteration, Latin phonetic keys, configurable dictionary + admin-managed synonyms, `pg_trgm` candidate retrieval, tiered relevance ranking. Suggestions endpoint. See `SEARCH_ENGINE.md`. |
| Cart | `carts/cart_items`; PUT syncs whole cart | Server-side cart (`Cart`, `CartItem`) with add, update quantity and remove. Stock-validated. Guest cart in localStorage, merged at login. |
| Wishlist | None | `wishlists/wishlist_items` | `WishlistItem(userId, productId)`. Add, remove, list. |
| Orders | None | One row per product line; single status mixes payment and fulfilment | **`Order` + `OrderItem`**. Order holds payment state (PENDING_PAYMENT → PAID → … / CANCELLED / REFUNDED). Each item holds fulfilment state, managed by its seller. Strict state machine (fixes B3). Price snapshots. |
| Checkout | Atomic, `FOR UPDATE`, server pricing, one payment per checkout | Same atomic approach, using **conditional stock decrement** (`stock >= qty`) in one transaction. Unpaid orders expire after `ORDER_PAYMENT_TTL_MINUTES` and stock is released (fixes B9). |
| Payments | None | Chapa initialize / verify / webhook; no amount check (B4); no signature check (B5); withdrawal double-spend (B2) | **Chapa** `Payment` table (unique `txRef`, amountCents, currency, status PENDING/SUCCESS/FAILED/CANCELLED/REFUNDED), `PaymentEvent` audit log. HMAC signature verification, **server-side verify with amount, currency and tx_ref match**, idempotent conditional transitions. Redirect never marks paid. Admin refund via Chapa Refund API. **No automated payouts** (B2 is not reproduced). |
| Reviews | None | `ratings`: one per order, seller-level | `Review`: one per (buyer, product), only after a DELIVERED purchase. Product average is cached. |
| Seller dashboard | None | Dashboard, products, stock, orders, ratings, profile | Overview stats (revenue, orders, items sold, low stock), product CRUD with images, inventory updates with `StockMovement` log, order-item fulfilment, sales history. |
| Admin dashboard | None | Dashboard, sellers (pending), users, orders, products, categories, disputes, customization | Stats, users (role/suspend), seller applications (approve/reject/suspend), product moderation (archive/restore), categories CRUD, orders, payments monitor + refund, search synonyms, platform settings. |
| Notifications | None | In-app + email + Socket.IO | Transactional emails via an SMTP adapter (logged to console in development). In-app notifications deferred (P3). |
| Escrow / disputes | None | BullMQ escrow release, disputes | Deferred (P3). Documented in `IMPLEMENTATION_PLAN.md`. |
| Telegram bot | Echo bot | Server-side bot notifications | Rebranded bot with `/search <term>` that calls the Mnalesh search API (supports Amharic and transliteration). |
| i18n | None | i18next en/am | Lightweight dictionary-based i18n (en/am) for UI chrome; bilingual product data. |
| Deployment | None | Docker + Render | Web → **Vercel**. API → **Render** (Docker) or any container host. DB → **Neon** Postgres (pooled + direct URLs). GitHub Actions CI. |
| Tests | None | Vitest + supertest (17 failing) | Vitest unit and integration (real Postgres), web component tests, Playwright E2E for the full buyer → seller → admin journey. |
