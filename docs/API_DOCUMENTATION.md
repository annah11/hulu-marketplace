# Mnalesh API

The base URL is `{API_PUBLIC_URL}/api/v1`. Locally that is `http://localhost:4000/api/v1`. A runnable collection of every endpoint is in [`postman/`](../postman): 86 requests in 12 folders, with tests and Local, Staging and Production environments.

## Conventions

**Envelope.** Every response uses one of these shapes:

```json
{ "success": true, "data": {}, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid", "details": { "fieldErrors": { "email": ["Enter a valid email"] } }, "requestId": "…" } }
```

**Status codes and error codes**

| Status | Code |
|---|---|
| 400 | `BAD_REQUEST` |
| 401 | `UNAUTHORIZED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT` or a specific code such as `INSUFFICIENT_STOCK` or `EMAIL_TAKEN` |
| 422 | `VALIDATION_ERROR` or `UNPROCESSABLE` |
| 429 | Rate limited |
| 502 | `BAD_GATEWAY` (Chapa error) |
| 503 | `SERVICE_UNAVAILABLE` (Chapa not configured) |
| 500 | `INTERNAL_ERROR` (the message is generic; details go to the logs) |

**Request IDs.** Every response carries an `X-Request-Id` header. Error bodies include it as `requestId`, so a report can be matched to the logs.

**Authentication.** Send `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes. To renew one, call `POST /auth/refresh`:
- API clients put `{ "refreshToken": "…" }` in the body.
- Browsers send the `mnalesh_rt` cookie together with the header `X-Mnalesh-Client: web`.

**Money.** Request bodies and response fields use integer **santim** (`priceCents: 150000` means 1,500.00 ETB). The one exception is the `minPrice` and `maxPrice` query filters, which take whole birr for convenience.

**Pagination.** `?page=1&pageSize=20`. `pageSize` can be at most 100. The response `meta` carries the totals.

**Rate limits**

| Scope | Default |
|---|---|
| Global | 600 requests per 15 minutes per IP (`RATE_LIMIT_*`) |
| `/auth/register`, `/auth/login`, `/auth/refresh` | 20 per 15 minutes (`AUTH_RATE_LIMIT_MAX`) |
| Search and suggestions | 120 per minute |

## Endpoints

Access levels used below: **P** = public, **A** = any signed-in user, **S** = approved seller (`/seller/apply` and `/seller/me` only need a signed-in user), **AD** = admin.

### Health and platform

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/health` (no `/api/v1` prefix) | P | Liveness |
| GET | `/health/ready` | P | Database check; reports whether payments are configured. Returns 503 when the database is unreachable. |
| GET | `/api/v1/` | P | Name and version |
| GET | `/settings/public` | P | Delivery fee, free-delivery threshold, announcements, support contacts |
| POST | `/internal/cron/expire-orders` | `Bearer CRON_SECRET` | Expires unpaid orders past `paymentDueAt` |

### Auth: `/auth`

| Method | Path | Access | Body |
|---|---|---|---|
| POST | `/register` | P | `name, email, password, phone?, preferredLanguage?` |
| POST | `/login` | P | `email, password` |
| POST | `/refresh` | P | `refreshToken?` (or the cookie) |
| POST | `/logout` | P | `refreshToken?` (or the cookie). Revokes the session. |
| POST | `/change-password` | A | `currentPassword, newPassword`. Revokes every existing session and issues a fresh one to the caller. |

### Users: `/users` (A)

| Method | Path | Notes |
|---|---|---|
| GET / PATCH | `/me` | Profile (`name, phone, preferredLanguage`) |
| DELETE | `/me` | Body `{ password }`. Anonymises the account; orders are kept. |
| GET / POST | `/me/addresses` | Address book |
| PATCH / DELETE | `/me/addresses/:id` | Only the caller's own addresses |

### Catalogue (P)

| Method | Path | Notes |
|---|---|---|
| GET | `/categories` | Tree with `productCount`; parent counts include their subcategories |
| GET | `/products` | `q, category (slug), seller (slug), minPrice, maxPrice (ETB), inStock=true, sort=relevance\|newest\|price_asc\|price_desc\|rating\|popular, page, pageSize`. With `q` and no explicit `sort`, results are ordered by multilingual relevance (see [SEARCH_ENGINE.md](SEARCH_ENGINE.md)). |
| GET | `/products/:slug` | Detail with images, seller, category, rating and recent reviews |
| GET | `/search/suggest` | `q, limit≤10`. Returns up to `limit` products and up to 3 categories. |
| GET | `/sellers/:slug` | Public shop profile and its products |

### Cart and wishlist (A)

| Method | Path | Notes |
|---|---|---|
| GET / DELETE | `/cart` | Read or clear the cart |
| POST | `/cart/items` | `productId, quantity`. Checks stock and product status. |
| PATCH / DELETE | `/cart/items/:id` | Change quantity or remove |
| POST | `/cart/merge` | `{ items: [{ productId, quantity }] }`. Merges a guest cart; quantities are capped at stock. |
| GET / POST | `/wishlist` | List, or add `{ productId }` |
| DELETE | `/wishlist/:productId` | Remove |

### Checkout and orders (A)

| Method | Path | Notes |
|---|---|---|
| POST | `/orders/checkout` | Either `addressId` or an inline `shipping` address (`saveAddress?`), plus `buyerNote?`. Prices and delivery fee come from the server. Stock is reserved atomically. Returns the order (`PENDING_PAYMENT`, `paymentDueAt`). |
| GET | `/orders` | The caller's orders (`status?`, paginated) |
| GET | `/orders/:id` | Owner only; anyone else gets 404 |
| POST | `/orders/:id/cancel` | `reason?`. Only while unpaid. Any pending payment is verified with Chapa first: if it was paid, the call returns 409 and the order becomes PAID. If Chapa can't be reached, the call fails and nothing is cancelled. |
| POST | `/orders/:id/confirm-delivery` | Buyer confirms items that have been shipped |
| POST | `/reviews` | `orderItemId, rating 1–5, comment?`. Only for delivered items, one per item. |

### Payments: Chapa (`/payments`) {#payments}

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/initialize` | A (order owner) | `{ orderId }` → `{ checkoutUrl, txRef }`. The amount is the order total from the database. |
| GET | `/verify/:txRef` | A (owner or admin) | Verifies with Chapa and returns `{ status, order }`. The return page calls this. |
| POST | `/chapa/webhook` | Chapa | Header `x-chapa-signature` or `chapa-signature` = HMAC-SHA256(secret, raw body). Deliveries are de-duplicated and re-verified with Chapa. Returns 401 on a bad signature, 200 once handled, and 5xx only for transient errors so that Chapa retries. |
| GET, POST | `/chapa/callback` | Chapa | `callback_url`. It only triggers a verification and is never trusted on its own. |

The order becomes PAID **only** when Chapa's verify API returns `success` with a matching `tx_ref`, amount and currency. The browser redirect (`return_url` = `{WEB_APP_URL}/checkout/result?tx_ref=…`) never changes state.

### Seller: `/seller`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/apply` | A | Shop application. The status starts as `PENDING`. |
| GET / PATCH | `/me` | A (applicant) | Own profile |
| GET | `/dashboard` | S | Revenue, orders, low-stock products, 30-day sales series |
| GET / POST | `/products` | S | List (`status?, q?`), or create with multipart `data` (JSON) and `images[]` (JPEG/PNG/WebP, checked by magic bytes, max `MAX_UPLOAD_MB`) |
| GET / PATCH / DELETE | `/products/:id` | S (owner) | Edit takes multipart with `keepImageIds`. Delete is a soft delete (`deletedAt` plus `ARCHIVED`) and removes the product from carts, so order history stays intact. |
| PATCH | `/products/:id/stock` | S (owner) | `{ delta }` or `{ quantity }` (exactly one), plus `note?`. Each call adds a ledger entry. |
| GET | `/orders` | S | The seller's own order items (`status?`) |
| PATCH | `/order-items/:id` | S (owner) | `{ status, trackingNote? }`. Allowed moves: PENDING → PROCESSING, SHIPPED or CANCELLED; PROCESSING → SHIPPED or CANCELLED; SHIPPED → DELIVERED (the buyer can also confirm delivery). Cancelling a paid item returns its stock and flags the payment for refund. |
| GET | `/sales` | S | Paginated list of the seller's paid order items |

### Admin: `/admin` (AD; every write goes to the audit log)

| Method | Path | Notes |
|---|---|---|
| GET | `/stats`, `/reports/sales?from&to`, `/audit-logs` | Dashboards |
| GET / PATCH | `/users`, `/users/:id` | Filter `role, status, q`. Change role or status (suspend). Admins cannot demote or suspend themselves. |
| GET / PATCH | `/sellers`, `/sellers/:id` | Approve, reject or suspend with a `note`. Approval promotes the user to `SELLER`. |
| GET / PATCH | `/products`, `/products/:id` | Moderate (`ACTIVE`/`ARCHIVED`) |
| GET / POST / PATCH / DELETE | `/categories[/:id]` | CRUD. A category in use cannot be deleted (409). |
| GET | `/orders`, `/orders/:id` | All orders, with payments and events |
| GET | `/payments` | Filter `status`, `requiresRefund=true` |
| POST | `/payments/:id/refund` | `{ amountCents?, reason? }` through Chapa's refund API. Partial refunds are allowed. |
| GET / POST / PATCH / DELETE | `/search/synonyms[/:id]` | Synonym groups |
| POST | `/search/reindex` | Rebuilds `normalizedSearchText` for every product |
| GET / PUT | `/settings` | Delivery fee, free-delivery threshold, announcements (EN/AM), support contacts |

## Chapa setup

1. In Chapa's dashboard, copy the **secret key** into `CHAPA_SECRET_KEY`. Use a test key for staging and the live key for production only.
2. Under Settings → Webhooks, set the URL to `{API_PUBLIC_URL}/api/v1/payments/chapa/webhook`, set a webhook secret, and copy the same value into `CHAPA_WEBHOOK_SECRET`.
3. `API_PUBLIC_URL` must be publicly reachable over HTTPS. Initialization also sends `callback_url` (`/payments/chapa/callback`) and `return_url` (`{WEB_APP_URL}/checkout/result`).
4. The API refuses to start in production without `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET` and `CRON_SECRET`.
