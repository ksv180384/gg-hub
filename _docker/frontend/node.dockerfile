FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS node_runtime

ARG TARGETARCH
RUN --mount=type=cache,id=gg-debian-20261129-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=gg-debian-20261129-archives-${TARGETARCH},target=/var/cache/apt/archives,sharing=locked \
    --mount=type=bind,source=_docker/patch-debian.sh,target=/tmp/patch-debian.sh \
    sh /tmp/patch-debian.sh
RUN --mount=type=cache,id=gg-npm-12.2.3,target=/var/cache/gg-npm,sharing=locked \
    --mount=type=bind,source=_docker/install-npm.sh,target=/tmp/install-npm.sh \
    sh /tmp/install-npm.sh

FROM node_runtime AS development
WORKDIR /gg

ENV PATH=/gg/node_modules/.bin:$PATH
# Vite/Rollup: дефолтный heap Node ~512 MiB часто мало. На VPS с ~1 GiB RAM не ставьте 4096 — нет физической памяти,
# процесс убьёт OOM killer. 768 MiB + swap 1–2 GiB обычно достаточно; иначе собирайте dist в CI и деплойте артефакт.
ENV NODE_OPTIONS=--max-old-space-size=768

COPY frontend/package.json frontend/package-lock.json ./
COPY --chmod=755 _docker/frontend/entrypoint.sh /entrypoint.sh

RUN --mount=type=cache,target=/root/.npm \
    npm config set fetch-retries 10 \
    && npm config set fetch-retry-mintimeout 15000 \
    && npm config set fetch-retry-maxtimeout 180000 \
    && npm config set fetch-timeout 600000 \
    && /entrypoint.sh true

# Если после смены зависимостей образ всё ещё без новых пакетов: docker compose build --no-cache gg-frontend

COPY frontend/ ./

ENTRYPOINT ["/entrypoint.sh"]

# В dev: exec node — без `npm run` (при SIGTERM от docker stop npm пишет «command failed», хотя это нормальное завершение).
CMD if [ "$NODE_ENV" = "production" ]; then \
      if [ "${GG_FRONTEND_PREBUILT:-0}" != "1" ]; then npm run build || exit 1; fi; \
      exec node server.mjs; \
    else \
      exec node server.mjs --dev; \
    fi
