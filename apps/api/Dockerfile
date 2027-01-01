FROM node:22-bookworm-slim AS base

RUN corepack enable

WORKDIR /app

FROM base AS build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
COPY tsconfig.json ./

RUN pnpm install --frozen-lockfile

RUN pnpm build

FROM base AS production

ENV NODE_ENV=production
ENV PORT=4000

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/dist ./dist
COPY --from=build /app/packages/database/prisma/migrations ./packages/database/prisma/migrations
COPY --from=build /app/scripts/migrate.mjs ./scripts/migrate.mjs

EXPOSE 4000

CMD ["node", "dist/main.js"]