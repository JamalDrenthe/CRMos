# Multi-stage production Dockerfile for CRMos Node.js Telephony Service
# Pinned Node 22 LTS Alpine image (never use floating :latest in production)
FROM node:22.14.0-alpine3.21 AS builder

WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22.14.0-alpine3.21 AS runtime

RUN apk add --no-cache ffmpeg tini ca-certificates \
  && addgroup -S crmos && adduser -S -G crmos crmos

WORKDIR /app
COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules

ENV NODE_ENV=production

USER crmos
EXPOSE 8090

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/health || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
