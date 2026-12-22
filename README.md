# Hulu Marketplace Monorepo

This repository is organized as a professional Turborepo structure for a marketplace platform.

## Structure

### Apps

- `apps/web`: Next.js buyer/seller portal.
- `apps/api`: Express.js business logic server.
- `apps/bot`: Telegram bot service (Node.js + TypeScript).

### Shared Packages

- `packages/database`: Shared Prisma schema and Prisma Client.
- `packages/ui`: Shared Tailwind-ready UI components.
- `packages/eslint-config`: Shared ESLint configs.
- `packages/typescript-config`: Shared TypeScript configs.

## Run The Workspace

Install dependencies from the repo root:

```sh
npm install
```

Run all development servers:

```sh
npm run dev
```

Run a single app/package:

```sh
npm run dev --workspace web
npm run dev --workspace api
npm run dev --workspace bot
```

## Database Package

Configure `packages/database/.env` from `.env.example`, then run:

```sh
npm run generate --workspace @mnalesh/database
npm run migrate:dev --workspace @mnalesh/database
```

## Quality Checks

```sh
npm run lint
npm run check-types
npm run build
```
