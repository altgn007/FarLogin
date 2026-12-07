# syntax=docker/dockerfile:1

# ---- Build stage ---------------------------------------------------------
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- Runtime stage -------------------------------------------------------
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json prisma.config.ts docker-entrypoint.sh ./
COPY prisma ./prisma
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "docker-entrypoint.sh"]
