FROM nginx:1.30.8-trixie@sha256:755983e0e0e568e4c86297cc91485d7a6f9fb73e42d8a19cdba3eac9e8b8cfc9

ARG TARGETARCH
RUN --mount=type=cache,id=gg-debian-20261129-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=gg-debian-20261129-archives-${TARGETARCH},target=/var/cache/apt/archives,sharing=locked \
    --mount=type=bind,source=_docker/patch-debian.sh,target=/tmp/patch-debian.sh \
    sh /tmp/patch-debian.sh
