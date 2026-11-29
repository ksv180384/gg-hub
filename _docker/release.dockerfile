# Named build contexts below are local stages defined in docker-bake.hcl.
FROM php_base AS php
COPY _docker/php/php.ini /usr/local/etc/php/php.ini
RUN --mount=type=cache,target=/root/.cache/composer \
    COMPOSER_CACHE_DIR=/root/.cache/composer composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction \
    && composer check-platform-reqs --no-dev
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev --no-audit --no-fund && npm run build && rm -rf node_modules
RUN ln -s ../storage/app/public public/storage
CMD ["bash", "/usr/local/bin/gg-start.sh"]

FROM frontend_base AS client
ARG CONSTANT_PARTY_CHAT_ENABLED=0
RUN NODE_OPTIONS=--max-old-space-size=3072 VITE_CONSTANT_PARTY_CHAT_ENABLED="$CONSTANT_PARTY_CHAT_ENABLED" npm run build \
    && node --test tests/ssr/*.test.mjs \
    && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node_runtime AS frontend
ARG CONSTANT_PARTY_CHAT_ENABLED=0
LABEL ru.gg-hub.constant-party-chat="$CONSTANT_PARTY_CHAT_ENABLED"
WORKDIR /gg
COPY --from=client /gg/package.json /gg/package-lock.json /gg/server.mjs ./
COPY --from=client /gg/node_modules ./node_modules
COPY --from=client /gg/dist ./dist
ENV NODE_ENV=production
CMD ["node", "server.mjs"]

FROM socket_base AS socket
RUN npm test
ENV NODE_ENV=production
ENTRYPOINT []
CMD ["node", "src/index.js"]

FROM nginx_base AS nginx
COPY --from=php /var/www/gg/public/ /var/www/gg/public/
COPY --from=client /gg/dist/client/ /var/www/frontend/dist/client/
# Keep an existing verification file created directly on the host before CI.
RUN if [ ! -f /var/www/gg/public/yandex_88d6d7e7c1fc5dcc.html ]; then \
        ln -s /srv/gg-host-public/yandex_88d6d7e7c1fc5dcc.html /var/www/gg/public/yandex_88d6d7e7c1fc5dcc.html; \
    fi
