# Multi-stage Dockerfile for NestJS API (compatible with GCP Cloud Run, Render, Railway)
FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat
RUN corepack enable && corepack prepare pnpm@10.6.5 --activate
WORKDIR /app

# 1. Install workspace dependencies
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @hktvmall-oms/shared --filter @hktvmall-oms/api

# 2. Build shared package, generate Prisma Client, and build NestJS API
FROM deps AS builder
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @hktvmall-oms/shared build
RUN pnpm --filter @hktvmall-oms/api exec prisma generate
RUN pnpm --filter @hktvmall-oms/api build

# 3. Lean production runtime image
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3001
WORKDIR /app

COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma

WORKDIR /app/apps/api
EXPOSE 3001

# Auto-apply Prisma migrations on startup, then launch NestJS
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
