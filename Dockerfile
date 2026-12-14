FROM node:22-alpine AS base

RUN apk add --no-cache openssl

FROM base AS migration-cli

WORKDIR /cli
COPY package.json package-lock.json ./
# Только CLI Prisma и его зависимости из того же lock-файла.
RUN node -e "const p=require('./package.json');require('fs').writeFileSync('package.json',JSON.stringify({private:true,dependencies:{prisma:p.devDependencies.prisma},overrides:p.overrides}))" \
    && npm ci --no-fund --no-audit

FROM base AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma.config.ts ./
COPY prisma ./prisma
# Если для Alpine нет готового модуля чтения SQLite, собираем его только в builder.
RUN apk add --no-cache python3 make g++ && npm ci

ENV NEXT_TELEMETRY_DISABLED=1

COPY next.config.mjs postcss.config.mjs tsconfig.json eslint.config.mjs ./
COPY src ./src
COPY scripts/database.* ./scripts/
COPY scripts/build-admin-css.mjs ./scripts/

RUN npm run build

FROM base AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NODE_EXTRA_CA_CERTS=/app/certs/gigachat-ca.pem

COPY certs/gigachat-ca.pem ./certs/
RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs \
    && chmod 755 /app/certs \
    && chmod 444 "$NODE_EXTRA_CA_CERTS" \
    && mkdir -p /app/data \
    && chown nextjs:nodejs /app/data \
    && chmod 700 /app/data

COPY --chmod=0555 docker/app-entrypoint.sh /usr/local/bin/vip-boat-entrypoint
ENTRYPOINT ["vip-boat-entrypoint"]

FROM runtime AS runner

# Изменения кода не должны сбрасывать кеш слоя с фотографиями каталога.
COPY --chown=nextjs:nodejs public ./public
COPY --from=builder --chown=nextjs:nodejs /app/public/admin-workspace.css ./public/admin-workspace.css
COPY --from=migration-cli /cli/node_modules ./node_modules
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY scripts/check-postgres.cjs scripts/database.cjs scripts/deploy-database.cjs ./scripts/
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/v1/site').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["sh", "-c", "node scripts/deploy-database.cjs && exec node server.js"]
