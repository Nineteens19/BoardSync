# syntax=docker/dockerfile:1.7
FROM node:22.14.0-alpine AS builder
WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile --filter @boardsync/shared... --filter @boardsync/web...

COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

RUN pnpm --filter @boardsync/shared build \
  && pnpm --filter @boardsync/web build

FROM caddy:2.9.1-alpine AS runtime

LABEL org.opencontainers.image.source="https://github.com/Nineteens19/BoardSync"
LABEL org.opencontainers.image.description="BoardSync Caddy Auto-TLS Reverse Proxy & React 19 Static SPA"

COPY infra/proxy/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/apps/web/dist /srv

EXPOSE 80 443

# Internal health endpoint works identically in HTTP (:80) and Auto-TLS HTTPS (domain) modes
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:2020/caddy-health || exit 1
