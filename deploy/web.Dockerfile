# syntax=docker/dockerfile:1
# The served web. Built from the root of the repository, for one installation: the
# addresses below are written into the pages, so a change of any needs a new image.

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /repo

FROM base AS build
ARG WEB_URL
ARG API_URL
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ARG GOOGLE_SIGN_IN
# Without them the build would quietly point at the example domain of the product.
RUN for address in "WEB_URL=$WEB_URL" "API_URL=$API_URL"; do \
    case ${address#*=} in \
      *example.org* | *example.com* | *example.net*) ;; \
      https://*) continue ;; \
    esac; \
    echo "${address%%=*} must be the https address of this installation" >&2; exit 1; \
  done
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches patches
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/android/package.json apps/android/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter '@huellas/web...'
COPY packages/shared packages/shared
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @huellas/shared build && STANDALONE=1 pnpm --filter @huellas/web build:server

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --chmod=755 deploy/entrypoint.sh /usr/local/bin/entrypoint
WORKDIR /app
COPY --from=build /repo/apps/web/dist-server/standalone ./
COPY --from=build /repo/apps/web/dist-server/static apps/web/dist-server/static
COPY --from=build /repo/apps/web/public apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/es" || exit 1
ENTRYPOINT ["entrypoint"]
CMD ["node", "apps/web/server.js"]
