#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
exec 9<.
flock -n 9 || { echo 'В этом каталоге уже идёт выкладка.' >&2; exit 1; }

stage='проверка окружения'
trap 'echo "Выкладка прервана на этапе «$stage». После устранения причины повторите команду." >&2' ERR
compose=(docker compose)
php_service=gg-php_8.4
run=("${compose[@]}" run --rm --no-deps -T)

for file in backend/.env backend/composer.lock backend/package-lock.json frontend/package-lock.json socket_server/package-lock.json; do
    if [[ ! -s "$file" ]]; then
        echo "Отсутствует обязательный файл $file." >&2
        exit 1
    fi
done

"${compose[@]}" config --format json | python3 -c '
import json, sys
env = json.load(sys.stdin)["services"]["gg-frontend"]["environment"]
if env.get("NODE_ENV") != "production":
    sys.exit("Укажите NODE_ENV=production в корневом .env на сервере.")
if env.get("VITE_SSR_API_ORIGIN", "").rstrip("/") == "http://gg-nginx:80":
    sys.exit("Для prod.conf внутренний адрес API использует порт 81. Исправьте VITE_SSR_API_ORIGIN.")
'
if [[ -z "$("${compose[@]}" ps -q --status running gg-mariadb)" ]]; then
    echo 'Для обновления нужна запущенная база gg-mariadb этого Compose-проекта.' >&2
    exit 1
fi

stage='сборка образов'
"${compose[@]}" build "$php_service" gg-frontend socket-server-nodejs gg-nginx

stage='проверка и скачивание PHP-зависимостей'
"${run[@]}" "$php_service" composer validate --no-check-publish --no-interaction
"${run[@]}" -e COMPOSER_VENDOR_DIR=/tmp/gg-prefetch-vendor "$php_service" \
    composer install --download-only --no-dev --no-scripts --no-plugins --prefer-dist --no-interaction

stage='установка зависимостей и сборка приложения'
"${compose[@]}" stop gg-frontend socket-server-nodejs "$php_service"
"${run[@]}" "$php_service" composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
"${run[@]}" "$php_service" composer check-platform-reqs --no-dev
"${run[@]}" "$php_service" npm ci --include=dev --no-audit --no-fund
"${run[@]}" "$php_service" npm run build
"${run[@]}" gg-frontend npm run build
"${run[@]}" socket-server-nodejs true

stage='настройки Laravel и миграции'
"${run[@]}" "$php_service" php artisan config:clear
"${run[@]}" "$php_service" php artisan route:clear
"${run[@]}" "$php_service" php artisan view:clear
"${run[@]}" "$php_service" php -r '
require "vendor/autoload.php";
$app = require "bootstrap/app.php";
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (!$app->environment("production") || config("app.debug")) {
    fwrite(STDERR, "Проверьте APP_ENV=production и APP_DEBUG=false в backend/.env.\n");
    exit(1);
}'
"${run[@]}" "$php_service" php artisan migrate --force --no-interaction

stage='запуск сервисов'
export GG_FRONTEND_PREBUILT=1
"${compose[@]}" up -d --no-deps --force-recreate "$php_service" socket-server-nodejs gg-frontend
# nginx resolves the PHP-FPM upstream when it loads its configuration.
"${compose[@]}" up -d --no-deps --force-recreate gg-nginx
"${compose[@]}" exec -T gg-nginx nginx -t

stage='проверка API, SSR и Socket.IO'
for ((attempt = 1; attempt <= 30; attempt++)); do
    if "${compose[@]}" exec -T gg-frontend node --input-type=module -e '
        const get = async (url, type) => {
            const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
            if (!res.ok) throw Error(url + " HTTP " + res.status);
            return res[type]();
        };
        const [games, page, handshake] = await Promise.all([
            get(new URL("/api/v1/games/catalog", process.env.VITE_SSR_API_ORIGIN), "json"),
            get("http://localhost:3008/games", "text"),
            get("http://socket-server-nodejs:3007/socket.io/?EIO=4&transport=polling", "text"),
        ]);
        if (!games || !/<h1\b/i.test(page) || !handshake.startsWith("0{")) process.exit(1);
    '; then
        echo 'Выкладка завершена. API, SSR и Socket.IO отвечают.'
        exit 0
    fi
    sleep 2
done
echo 'Проверка доступности не прошла. Проверьте docker compose logs --tail=80 для сервисов приложения.' >&2
exit 1
