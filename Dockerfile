# ── 1. Build du front Angular ──
FROM node:22-bookworm-slim AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npx ng build

# ── 2. Build du serveur Node.js ──
FROM node:22-bookworm-slim AS server
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npx prisma generate && npm run build && npm prune --omit=dev && npx prisma generate

# ── 3. Image finale ──
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_URL=file:/data/db/quizz.db \
    MEDIA_DIR=/data/media \
    PUBLIC_DIR=/app/public
RUN mkdir -p /data/db /data/media
COPY --from=server /app/server/package.json ./
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/prisma ./prisma
COPY --from=server /app/server/dist ./dist
COPY --from=client /app/client/dist/client/browser ./public
EXPOSE 3000
# Les migrations sont appliquées à chaque démarrage : la base est créée / mise à jour automatiquement.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
