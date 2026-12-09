#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
exec 9<.
flock -n 9 || { echo 'В этом каталоге уже идёт выкладка.' >&2; exit 1; }

mode=deploy
if (( $# )); then
    if (( $# != 1 )) || [[ $1 != --list-old-images && $1 != --clean-old-images ]]; then
        echo 'Использование: bash scripts/deploy-prod.sh [--list-old-images | --clean-old-images]' >&2
        exit 2
    fi
    mode=$1
fi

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
if frontend.get("VITE_SSR_API_ORIGIN") != "http://gg-nginx:81":
    sys.exit("Проверьте compose.production.yml: prod.conf обслуживает внутренний API по адресу http://gg-nginx:81.")
for name in sys.argv[1:]:
    if services[name].get("build"):
        sys.exit("Production Compose должен использовать готовые образы. Обновите Docker Compose.")
    print(services[name]["image"])
print(frontend.get("VITE_CONSTANT_PARTY_CHAT_ENABLED") or "0")
' "${services[@]}")
mapfile -t settings <<<"$config"
images=("${settings[@]:0:4}")
chat_flag=${settings[4]}
history=.deploy/image-history

clean_old_images() {
    local -A keep=()
    local -a releases=() release_images=()
    local image release inventory id containers
    local prefix=${images[0]%/php:*}
    local candidates=0 failed=0

    for image in "${images[@]}"; do
        keep["$image"]=1
    done
    if [[ -f $history ]]; then
        mapfile -t -n 2 releases < "$history"
        for release in "${releases[@]}"; do
            read -ra release_images <<< "$release"
            for image in "${release_images[@]}"; do
                keep["$image"]=1
            done
        done
    fi

    inventory=$(docker image ls --no-trunc --filter label=ru.gg-hub.build --format '{{.Repository}}:{{.Tag}} {{.ID}}')
    while read -r image id; do
        [[ $image =~ :sha-[0-9a-f]{40}$ ]] || continue
        case "${image%:*}" in
            "$prefix/php"|"$prefix/frontend"|"$prefix/socket"|"$prefix/nginx") ;;
            *) continue ;;
        esac
        [[ -z ${keep[$image]+present} ]] || continue
        # A stopped container may have been created from another tag for the same ID.
        containers=$(docker container ls --all --quiet --filter "ancestor=$id")
        [[ -z $containers ]] || continue

        candidates=$((candidates + 1))
        if [[ $mode == --list-old-images ]]; then
            echo "$image"
        elif ! docker image rm --no-prune "$image"; then
            echo "Не удалось удалить $image. Следующая очистка проверит его снова." >&2
            failed=1
        fi
    done <<< "$inventory"

    if (( candidates == 0 )); then
        echo 'Старых образов приложения для удаления нет.'
    fi
    if [[ $mode == --clean-old-images && $failed == 1 ]]; then
        return 1
    fi
}

if [[ $mode != deploy ]]; then
    stage='очистка старых образов'
    clean_old_images
    exit 0
fi

if [[ -z "$("${compose[@]}" ps -q --status running gg-mariadb)" ]]; then
    echo 'Для обновления нужна запущенная MariaDB этого Compose-проекта.' >&2
    exit 1
fi

stage='очистка образов перед скачиванием'
clean_old_images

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
last_error=''
for ((attempt = 1; attempt <= 30; attempt++)); do
    if reason=$("${compose[@]}" exec -T gg-frontend node --input-type=module < scripts/check-release-health.mjs 2>&1); then
        break
    fi
    if [[ -n $reason && $reason != "$last_error" ]]; then
        printf '%s\n' "$reason" >&2
        last_error=$reason
    fi
    if [[ $attempt == 30 ]]; then
        echo 'Проверка доступности не прошла. Проверьте docker compose logs --tail=80 для сервисов приложения.' >&2
        exit 1
    fi
    sleep 2
done

stage='учёт загруженных релизов'
mkdir -p .deploy
current="${images[*]}"
{
    echo "$current"
    if [[ -f $history ]]; then
        awk -v current="$current" 'NF && $0 != current { print; exit }' "$history"
    fi
} > "$history.tmp"
mv "$history.tmp" "$history"
stage='очистка образов после выкладки'
clean_old_images
echo "Выкладка $GG_RELEASE_SHA завершена. API, SSR и Socket.IO отвечают."
