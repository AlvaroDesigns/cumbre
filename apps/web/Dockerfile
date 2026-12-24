FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://api:3001
RUN npm install -g pnpm@10.29.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/config ./packages/config
COPY packages/types ./packages/types
COPY packages/ui ./packages/ui
COPY apps/web ./apps/web
RUN pnpm install --frozen-lockfile --filter @cumbre/web... --filter cumbre && pnpm --filter @cumbre/web... -r build
FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://api:3001
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
CMD ["apps/web/node_modules/.bin/vite","preview","--host","0.0.0.0","--port","3000"]
