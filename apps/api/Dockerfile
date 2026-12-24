FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10.29.3
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter @cumbre/api... --filter cumbre && pnpm --filter @cumbre/api... -r build
FROM base AS runtime
ENV NODE_ENV=production HOST_API=0.0.0.0 PORT=3001
COPY --from=build /app ./
USER node
EXPOSE 3001
CMD ["node","apps/api/dist/main.js"]
