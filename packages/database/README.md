# @repo/database

Shared Prisma schema and Prisma Client for all marketplace apps.

## Quick start

1. Copy `.env.example` to `.env` and set `DATABASE_URL`.
2. Run `npm run generate --workspace @repo/database`.
3. Run `npm run migrate:dev --workspace @repo/database`.

Import the client in other packages:

```ts
import { db } from "@repo/database";
```
