FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS node_runtime
FROM composer/composer:2.11.3-bin@sha256:2990de2e55e336422625cdac47b76dcf66a19e5b624d9c8b2f2c30a016242a58 AS composer_runtime

FROM php:8.4.28-fpm-trixie@sha256:89598ce2b089ebe8dd3772f7188a2d47300145fbcea6578de2db96c8e8f026bb

WORKDIR /var/www/gg

ARG TARGETARCH
RUN --mount=type=cache,id=gg-debian-20261129-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=gg-debian-20261129-archives-${TARGETARCH},target=/var/cache/apt/archives,sharing=locked \
    --mount=type=bind,source=_docker/patch-debian.sh,target=/tmp/patch-debian.sh \
    sh /tmp/patch-debian.sh \
    && apt-get install -y --no-install-recommends zlib1g-dev g++ git libicu-dev zip unzip libzip-dev \
    libpng-dev libjpeg-dev libwebp-dev libfreetype6-dev
RUN docker-php-ext-install intl opcache pdo pdo_mysql \
    && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
    && docker-php-ext-install gd \
    && docker-php-ext-configure zip \
    && docker-php-ext-install zip

# Download over HTTPS directly: PECL channel discovery can fail on the build host.
# Keep this separate so a download retry reuses compiled PHP extensions.
RUN curl --fail --show-error --location \
        --retry 5 --retry-delay 3 --retry-all-errors \
        --connect-timeout 20 --max-time 120 \
        https://pecl.php.net/get/apcu-5.1.28.tgz -o /tmp/apcu.tgz \
    && echo 'ca9c1820810a168786f8048a4c3f8c9e3fd941407ad1553259fb2e30b5f057bf  /tmp/apcu.tgz' | sha256sum -c - \
    && pecl install /tmp/apcu.tgz \
    && docker-php-ext-enable apcu \
    && php -r 'exit(extension_loaded("apcu") ? 0 : 1);' \
    && rm /tmp/apcu.tgz

COPY --from=composer_runtime /composer /usr/local/bin/composer
ENV COMPOSER_ALLOW_SUPERUSER=1

# Use the same patched Node.js branch as frontend and socket server.
COPY --from=node_runtime /usr/local/bin/node /usr/local/bin/node
RUN --mount=type=cache,id=gg-npm-12.2.3,target=/var/cache/gg-npm,sharing=locked \
    --mount=type=bind,source=_docker/install-npm.sh,target=/tmp/install-npm.sh \
    sh /tmp/install-npm.sh \
    && ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && node --version \
    && npm --version

COPY ./backend /var/www/gg
#COPY ./_docker/php /var/www/gg/php

# Скрипт запуска контейнера (queue:work + schedule:work + php-fpm).
# Содержимое смонтируется поверх volume'ом из docker-compose.yml — кладём дефолт сюда тоже, чтобы образ был самодостаточен.
COPY ./_docker/php/start.sh /usr/local/bin/gg-start.sh
RUN chmod +x /usr/local/bin/gg-start.sh

RUN mkdir -p storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data /var/www/gg

EXPOSE 9000
#CMD ["php-fpm"]
#CMD ["php", "artisan", "queue:work"]
#CMD ["sh", "-c", "php-fpm & npm run dev & php artisan queue:work"]
# Запуск команд в зависимости от окружения
#CMD if [ "$APP_ENV" = "dev" ]; then \
#        php-fpm & \
#        php artisan queue:work & \
#        npm run dev & \
#    else \
#        php-fpm & \
#        php artisan queue:work; \
#        php artisan inertia:start-ssr; \
#    fi
