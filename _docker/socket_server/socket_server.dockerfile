FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6

ARG TARGETARCH
RUN --mount=type=cache,id=gg-debian-20261129-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=gg-debian-20261129-archives-${TARGETARCH},target=/var/cache/apt/archives,sharing=locked \
    --mount=type=bind,source=_docker/patch-debian.sh,target=/tmp/patch-debian.sh \
    sh /tmp/patch-debian.sh
RUN --mount=type=cache,id=gg-npm-12.2.3,target=/var/cache/gg-npm,sharing=locked \
    --mount=type=bind,source=_docker/install-npm.sh,target=/tmp/install-npm.sh \
    sh /tmp/install-npm.sh

WORKDIR /var/www/socket_server
COPY socket_server/package.json socket_server/package-lock.json ./
COPY --chmod=755 _docker/frontend/entrypoint.sh /entrypoint.sh
RUN /entrypoint.sh true
COPY socket_server/ ./

ENV FASTIFY_ADDRESS=0.0.0.0
EXPOSE 3007
ENTRYPOINT ["/entrypoint.sh"]
CMD if [ "$NODE_ENV" = "production" ]; then exec node src/index.js; else exec node --watch src/index.js; fi


