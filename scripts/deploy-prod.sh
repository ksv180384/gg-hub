#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
exec 9<.
flock -n 9 || { echo 'В этом каталоге уже идёт выкладка.' >&2; exit 1; }

stage='проверка окружения'
trap 'echo "Выкладка прервана на этапе «$stage». После устранения причины повторите команду." >&2' ERR
GG_RELEASE_SHA=$(git rev-parse --verify 'HEAD^{commit}')
export GG_RELEASE_SHA
compose=(docker compose -f docker-compose.yml -f compose.production.yml)
php_service=gg-php_8.4
services=("$php_service" gg-frontend socket-server-nodejs gg-nginx)
run=("${compose[@]}" run --rm --no-deps --pull never -T)

if [[ ! -s backend/.env || ! -d backend/storage ]]; then
    echo 'Проверьте backend/.env и каталог backend/storage существующей установки.' >&2
    exit 1
fi
config=$("${compose[@]}" config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
frontend = services["gg-frontend"]["environment"]
if frontend.get("VITE_SSR_API_ORIGIN", "").rstrip("/") == "http://gg-nginx:80":
    sys.exit("В prod.conf внутренний адрес API использует порт 81. Исправьте VITE_SSR_API_ORIGIN.")
for name in sys.argv[1:]:
    if services[name].get("build"):
        sys.exit("Production Compose должен использовать готовые образы. Обновите Docker Compose.")
    print(services[name]["image"])
print(frontend.get("VITE_CONSTANT_PARTY_CHAT_ENABLED") or "0")
' "${services[@]}")
mapfile -t settings <<<"$config"
images=("${settings[@]:0:4}")
chat_flag=${settings[4]}
if [[ -z "$("${compose[@]}" ps -q --status running gg-mariadb)" ]]; then
    echo 'Для обновления нужна запущенная MariaDB этого Compose-проекта.' >&2
    exit 1
fi

stage="скачивание образов для $GG_RELEASE_SHA"
echo "Скачиваю четыре образа для $GG_RELEASE_SHA."
# Git pull can finish while Actions is still building this commit.
deadline=$((SECONDS + 3600))
build_id=''
for image in "${images[@]}"; do
    retried_after_publication=false
    while ! message=$(docker pull --quiet "$image" 2>&1); do
        if [[ $image =~ ^ghcr\.io/([a-z0-9._-]+/[a-z0-9._-]+)/[^/]+$ ]]; then
            repository=${BASH_REMATCH[1]}
            error=${message,,}
            if [[ $error == *denied* || $error == *unauthorized* ]]; then
                checks="https://github.com/$repository/commit/$GG_RELEASE_SHA/checks"
                if [[ $retried_after_publication == false ]]; then
                    status=$(python3 scripts/release_status.py "$repository" "$GG_RELEASE_SHA")
                    case "$status" in
                        active)
                            if (( SECONDS < deadline )); then
                                echo "Release images ещё работает. Повтор через минуту. $checks"
                                sleep 60
                                continue
                            fi
                            echo "Истекло время ожидания Release images. $checks" >&2
                            exit 1 ;;
                        success)
                            # Publication may have completed between the pull and the status lookup.
                            retried_after_publication=true
                            continue ;;
                        unknown)
                            echo "Проверьте публикацию образов для этого коммита. $checks" >&2 ;;
                        *)
                            echo "Release images завершился со статусом $status. Откройте журнал и проверьте шаг публикации. $checks" >&2
                            exit 1 ;;
                    esac
                fi
                echo "$message" >&2
                echo "Для приватного пакета выполните docker login ghcr.io -u ВАШ_ЛОГИН под пользователем выкладки. Введите токен GitHub (classic) с read:packages от аккаунта с доступом к пакету." >&2
                exit 1
            fi
        fi
        if [[ $message =~ (manifest[[:space:]]unknown|manifest[[:space:]]not[[:space:]]found|:sha-[0-9a-f]{40}[^[:space:]]*[[:space:]]not[[:space:]]found) && $SECONDS -lt $deadline ]]; then
            echo "CI ещё не опубликовал $image. Повтор через 15 секунд."
            sleep 15
        else
            echo "$message" >&2
            echo 'Проверьте сборку Release images в GitHub Actions и доступ Docker к реестру.' >&2
            exit 1
        fi
    done
    metadata=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}} {{index .Config.Labels "ru.gg-hub.build"}}' "$image")
    read -r revision image_build <<<"$metadata"
    if [[ $revision != "$GG_RELEASE_SHA" || -z $image_build || $image_build == '<no value>' || ( -n $build_id && $image_build != "$build_id" ) ]]; then
        echo "Образ $image не совпадает с комплектом релиза. Проверьте публикацию CI и повторите выкладку." >&2
        exit 1
    fi
    build_id=$image_build
done
built_chat=$(docker image inspect --format '{{index .Config.Labels "ru.gg-hub.constant-party-chat"}}' "${images[1]}")
enabled() { case "${1,,}" in 1|true|yes|on) echo 1 ;; *) echo 0 ;; esac; }
if [[ $(enabled "$chat_flag") != "$(enabled "$built_chat")" ]]; then
    echo 'Согласуйте CONSTANT_PARTY_CHAT_ENABLED в переменных GitHub Actions и в .env сервера.' >&2
    exit 1
fi

stage='проверка Laravel'
"${run[@]}" "$php_service" php -r '
require "vendor/autoload.php";
$app = require "bootstrap/app.php";
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (!$app->environment("production") || config("app.debug") || !config("app.key")) {
    fwrite(STDERR, "Проверьте APP_ENV=production, APP_DEBUG=false и APP_KEY в backend/.env.\n");
    exit(1);
}
$app->make("db")->connection()->getPdo();
'

stage='применение миграций'
"${compose[@]}" stop gg-frontend socket-server-nodejs "$php_service"
"${run[@]}" "$php_service" php artisan view:clear
"${run[@]}" "$php_service" php artisan migrate --force --no-interaction

stage='запуск сервисов'
"${compose[@]}" up -d --no-deps --no-build --pull never --force-recreate "$php_service" socket-server-nodejs gg-frontend
# nginx resolves the PHP-FPM upstream when it loads its configuration.
"${compose[@]}" up -d --no-deps --no-build --pull never --force-recreate gg-nginx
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
        break
    fi
    if [[ $attempt == 30 ]]; then
        echo 'Проверка доступности не прошла. Проверьте docker compose logs --tail=80 для сервисов приложения.' >&2
        exit 1
    fi
    sleep 2
done

# Only expire releases recorded by this checkout after a successful readiness check.
stage='учёт загруженных релизов'
mkdir -p .deploy
history=.deploy/image-history
current="${images[*]}"
{
    echo "$current"
    if [[ -f $history ]]; then grep -Fxv -- "$current" "$history" || true; fi
} > "$history.tmp"
mapfile -t releases < "$history.tmp"
printf '%s\n' "${releases[@]:0:2}" > "$history.tmp"
for release in "${releases[@]:2}"; do
    read -ra obsolete <<<"$release"
    pending=0
    for image in "${obsolete[@]}"; do
        if [[ $image == "${images[0]%/php:*}/"* && $image =~ /(php|frontend|socket|nginx):sha-[0-9a-f]{40}$ ]] && docker image inspect "$image" > /dev/null 2>&1; then
            docker image rm "$image" || pending=1
        fi
    done
    if ((pending)); then echo "$release" >> "$history.tmp"; fi
done
mv "$history.tmp" "$history"
echo "Выкладка $GG_RELEASE_SHA завершена. API, SSR и Socket.IO отвечают."
