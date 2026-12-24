# Production images of the store. Built from the repository root:
#
#   node scripts/ops/build-images.mjs
#
# which runs `docker build -f deploy/Dockerfile` twice, for the two images below, with the Node
# version from .nvmrc and a version label. Nothing here pushes an image anywhere.
#
#   app       What runs: the API, the worker and the web server. One image, three commands
#             (deploy/compose.production-like.yml). They share the contracts package and are
#             only ever deployed and rolled back together, so one image means one version.
#   migrate   The one-off job that applies the database migrations (`prisma migrate deploy`).
#             It needs the Prisma command line, which is a development dependency and so is
#             not in `app`.
#
# Reproducible as far as the inputs are pinned: the base image by its version tag, every npm
# package by package-lock.json (`npm ci`), and install scripts only as `allowScripts` in
# package.json permits (docs/adr/0012-dependencies-as-installed.md). .dockerignore keeps
# settings, tests and documents out of the build altogether.

# Must be the version in .nvmrc. scripts/ops/build-images.mjs passes it; the default is for
# a plain `docker build`.
ARG NODE_VERSION=26.14.0
ARG NODE_IMAGE=node:${NODE_VERSION}-bookworm-slim

FROM ${NODE_IMAGE} AS base
WORKDIR /app
# npm prints nothing about funding or updates, and never asks a question.
ENV NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# --- The package manifests alone ---------------------------------------------------------------
# So that the two `npm ci` steps below run again only when a manifest or the lockfile changes,
# not on every edit to the source, and without this file having to list the workspaces.
FROM base AS manifests
COPY . /src
RUN cd /src \
 && mkdir /manifests \
 && cp package.json package-lock.json .npmrc /manifests/ \
 && find apps packages -mindepth 2 -maxdepth 2 -name package.json \
      -exec sh -c 'mkdir -p "/manifests/$(dirname "$1")" && cp "$1" "/manifests/$1"' _ {} \;

# --- Everything the build needs, exactly as the lockfile says ----------------------------------
FROM base AS deps
COPY --from=manifests /manifests/ ./
RUN npm ci

# --- The build -----------------------------------------------------------------------------------
FROM deps AS build
COPY . .
# Generates the contracts output, the Prisma client and the route types, then builds the API
# (tsc) and the web app (react-router build). The same command a developer and CI run.
RUN npm run build

# --- Only what runs --------------------------------------------------------------------------------
FROM base AS prod-deps
COPY --from=manifests /manifests/ ./
RUN npm ci --omit=dev

# --- app: the API, the worker and the web server ---------------------------------------------------
FROM base AS app
ARG APP_VERSION=0.0.0-dev
ARG GIT_REVISION=unknown
LABEL org.opencontainers.image.title="hardware-commerce app" \
      org.opencontainers.image.description="API, worker and web server of the store. Settings come from the environment." \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_REVISION}"

# NODE_ENV=production also means that no `.env` file is ever read (there is none in the image).
# APP_VERSION is what the health endpoint and every log line report.
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    MEDIA_DIR=/data/media

# The folder for uploaded pictures. A volume mounted here takes this folder's owner, so the
# API, which does not run as root, can write to it.
RUN mkdir -p /data/media && chown node:node /data/media

# Manifests and production dependencies, wherever npm put them (the root and the workspaces).
COPY --from=prod-deps /app/ ./
# What the build made. A new workspace that runs in production needs a line here.
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/apps/api/dist apps/api/dist
# The API reads this folder to tell whether every migration of its build is applied (readiness).
COPY --from=build /app/apps/api/prisma/migrations apps/api/prisma/migrations
COPY --from=build /app/apps/web/build apps/web/build
# The web server is run by Node as TypeScript: there is no build step for it (ADR 0011).
COPY --from=build /app/apps/web/server.ts apps/web/server.ts
COPY --from=build /app/apps/web/server apps/web/server

# The user the official Node image provides; not root.
USER node
EXPOSE 3000 8080
# Each service names its own command. Started without one, the image says what it is.
CMD ["node", "-e", "console.log('hardware-commerce app ' + process.env.APP_VERSION + ': start it with one of the commands in deploy/compose.production-like.yml')"]

# --- migrate: applies the migrations, then exits ---------------------------------------------------
FROM deps AS migrate
ARG APP_VERSION=0.0.0-dev
ARG GIT_REVISION=unknown
LABEL org.opencontainers.image.title="hardware-commerce migrate" \
      org.opencontainers.image.description="One-off job: prisma migrate deploy. Needs DATABASE_URL." \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_REVISION}"
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    # Prisma's command line asks its own servers whether a newer version exists. Not from here.
    CHECKPOINT_DISABLE=1
# Straight from the source: this image does not wait for, or depend on, the build above.
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/prisma.config.ts
WORKDIR /app/apps/api
USER node
# Applies what has not been applied yet and never changes or creates a migration. Exit code 0
# only when the database is at this build's schema.
CMD ["npx", "--no-install", "prisma", "migrate", "deploy"]
