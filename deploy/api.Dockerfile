# syntax=docker/dockerfile:1
# The API, and the migrations of its database. Built from the root of the repository.

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /repo

FROM base AS build
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches patches
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/android/package.json apps/android/
# The scripts that pnpm-workspace.yaml allows have to run: one downloads the engine that
# applies migrations, another builds the job queue. The one of this repository, for whoever
# develops it, does not.
RUN npm pkg delete scripts.prepare && pnpm install --frozen-lockfile --filter '@levy/api...'
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @levy/shared build \
  && pnpm --filter @levy/api db:generate \
  && pnpm --filter @levy/api build \
  && pnpm --filter @levy/api deploy --prod /out/api \
  && pnpm --filter @levy/api deploy --dev /out/migrate
# The client ships a query compiler for every database: only PostgreSQL's is used.
RUN find /out/api/node_modules/.pnpm/@prisma+client@*/node_modules/@prisma/client/runtime \
    -name 'query_compiler_*' ! -name '*.postgresql.*' -delete

FROM base AS runtime
COPY --chmod=755 deploy/entrypoint.sh /usr/local/bin/entrypoint
ENV NODE_ENV=production
WORKDIR /app
ENTRYPOINT ["entrypoint"]

FROM runtime AS migrate
ENV PATH=/app/node_modules/.bin:$PATH PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1
COPY --from=build /out/migrate/node_modules node_modules
COPY apps/api/prisma prisma
COPY apps/api/prisma.config.ts ./
COPY --chmod=755 deploy/migrate.sh /usr/local/bin/migrate
USER node
CMD ["migrate"]

FROM runtime AS api
COPY --from=build /out/api/node_modules node_modules
COPY --from=build /out/api/dist dist
COPY --from=build /out/api/package.json ./
USER node
EXPOSE 3101
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${API_PORT:-3101}/health" || exit 1
CMD ["node", "dist/main.js"]
