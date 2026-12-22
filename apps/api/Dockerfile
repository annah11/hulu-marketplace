# syntax=docker/dockerfile:1
# Mnalesh API image. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t mnalesh-api .
# Run migrations as a release step (same image):
#   docker run --rm --env-file .env.production mnalesh-api npm run migrate:deploy
# Configuration comes only from environment variables at runtime; nothing secret is baked in.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Workspace manifests only, so dependency layers cache across source changes.
FROM base AS manifests
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/database/package.json packages/database/
COPY packages/validators/package.json packages/validators/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/typescript-config/package.json packages/typescript-config/

# Full install + bundle (tsup inlines @mnalesh/* workspace packages).
FROM manifests AS build
RUN npm ci --ignore-scripts --no-audit --no-fund \
  -w @mnalesh/api -w @mnalesh/database -w @mnalesh/validators \
  -w @mnalesh/typescript-config -w @mnalesh/eslint-config
COPY packages ./packages
COPY apps/api ./apps/api
RUN npx prisma generate --schema packages/database/prisma/schema.prisma \
  && npm run build -w @mnalesh/api

# Production dependencies of the API and database package only.
FROM manifests AS prod-deps
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  -w @mnalesh/api -w @mnalesh/database
COPY packages/database/prisma ./packages/database/prisma
RUN npx prisma generate --schema packages/database/prisma/schema.prisma

FROM base AS runtime
ENV NODE_ENV=production \
    PORT=4000
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/packages/database/prisma ./packages/database/prisma
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --chown=node:node apps/api/docker/package.json ./package.json
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]
