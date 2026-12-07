# syntax=docker/dockerfile:1
# Guide §3.6: multi-stage, non-root, migrations run by the entrypoint on every start.

FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

# ---- build: all deps, Prisma client, compile TypeScript ----
FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- prod-deps: runtime deps only (prisma CLI included: the entrypoint migrates) ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
# postinstall runs `prisma generate` for this platform (linux-musl)
RUN npm ci --omit=dev && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3002
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node package.json docker-entrypoint.sh ./
USER node
EXPOSE 3002
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- "http://localhost:${PORT}/health" > /dev/null || exit 1
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]
