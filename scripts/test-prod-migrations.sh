#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

# Exercise MariaDB DDL using the checkout and its installed Composer dependencies.
# Both test containers use an isolated network and temporary writable filesystems.
test -f backend/vendor/autoload.php
php_image=${1:-$(docker compose images -q gg-php_8.4)}
db_image=${2:-$(docker compose images -q gg-mariadb)}
: "${php_image:?Pass a PHP application image as the first argument}"
: "${db_image:?Pass a MariaDB image as the second argument}"
network=$(docker network create --internal "gg-migration-test-$$")
database=''
cleanup() {
    if [[ -n "$database" ]]; then docker rm -f "$database" >/dev/null; fi
    docker network rm "$network" >/dev/null
}
trap cleanup EXIT

database=$(docker run -d --network "$network" --network-alias test-db --tmpfs /var/lib/mysql \
    -e MARIADB_DATABASE=release_test -e MARIADB_ROOT_PASSWORD=disposable-test "$db_image")
for ((attempt = 1; attempt <= 60; attempt++)); do
    if docker exec "$database" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then break; fi
    sleep 1
done
php_container=(docker run --rm --network "$network" \
    --mount "type=bind,src=$PWD/backend,dst=/var/www/gg,readonly" \
    --mount type=bind,src=/dev/null,dst=/var/www/gg/.env,readonly \
    --tmpfs /var/www/gg/bootstrap/cache --tmpfs /var/www/gg/storage \
    -e APP_ENV=production -e APP_DEBUG=false -e APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
    -e DB_CONNECTION=mariadb -e DB_HOST=test-db -e DB_USERNAME=root -e DB_PASSWORD=disposable-test)
sql=(docker exec -i -e MYSQL_PWD=disposable-test "$database" mariadb --batch --skip-column-names)
migrate() {
    local db_name=$1
    shift
    "${php_container[@]}" -e "DB_DATABASE=$db_name" --entrypoint sh "$php_image" -ec '
        mkdir -p storage/framework/views storage/framework/cache/data storage/logs
        php artisan migrate --force --no-interaction "$@"
    ' sh "$@"
}

migrate release_test
migrate release_test | grep -F 'Nothing to migrate'

# A deployed database can have the initial migration recorded while the tables are missing.
repair=2026_11_30_075641_restore_missing_server_group_tables
repair_server_groups() {
    "${sql[@]}" release_test -e "DELETE FROM migrations WHERE migration = '$repair'"
    migrate release_test --path="database/migrations/$repair.php"
}

"${sql[@]}" release_test <<'SQL'
DROP TABLE server_group_server, server_groups;
INSERT INTO games (id, name, slug) VALUES (91, 'Merge game', 'merge-game');
INSERT INTO localizations (id, game_id, code, name) VALUES (91, 91, 'en', 'English');
INSERT INTO servers (id, game_id, localization_id, name, slug) VALUES (91, 91, 91, 'Test server', 'test-server');
SQL
[[ "$("${sql[@]}" release_test -e "SELECT COUNT(*) FROM migrations WHERE migration = '2026_02_19_100000_create_server_groups_table'")" == 1 ]]
repair_server_groups
"${sql[@]}" release_test <<'SQL'
INSERT INTO server_groups (id, game_id, localization_id, name, slug) VALUES (91, 91, 91, 'Existing group', 'existing-group');
INSERT INTO server_group_server (server_group_id, server_id) VALUES (91, 91);
DROP TABLE server_group_server;
SQL
repair_server_groups
[[ "$("${sql[@]}" release_test -e 'SELECT name FROM server_groups WHERE id = 91')" == 'Existing group' ]]
"${sql[@]}" release_test -e 'INSERT INTO server_group_server (server_group_id, server_id) VALUES (91, 91)'
repair_server_groups
[[ "$("${sql[@]}" release_test -e 'SELECT COUNT(*) FROM server_group_server WHERE server_group_id = 91 AND server_id = 91')" == 1 ]]
"${sql[@]}" release_test -e 'DELETE FROM servers WHERE id = 91'
[[ "$("${sql[@]}" release_test -e 'SELECT COUNT(*) FROM server_group_server WHERE server_group_id = 91')" == 0 ]]

# A deployed database already has the old migrations recorded but will pick up
# the two preparation steps on its next release. Its final schema must survive.
"${sql[@]}" release_test -e "DELETE FROM migrations WHERE migration IN (
    '2026_03_09_110959_prepare_legacy_post_type_for_status_migration',
    '2026_04_18_095959_prepare_legacy_tag_user_constraint')"
migrate release_test
[[ -z "$("${sql[@]}" release_test -e "SHOW COLUMNS FROM posts LIKE 'type'")" ]]

# Reproduce the MariaDB state after a renamed column and an interrupted ADD FOREIGN KEY.
"${sql[@]}" <<'SQL'
CREATE DATABASE release_partial;
USE release_partial;
CREATE TABLE users (id BIGINT UNSIGNED PRIMARY KEY);
CREATE TABLE guilds (id BIGINT UNSIGNED PRIMARY KEY);
CREATE TABLE tags (
    id BIGINT UNSIGNED PRIMARY KEY,
    used_by_user_id BIGINT UNSIGNED NULL,
    created_by_user_id BIGINT UNSIGNED NULL,
    CONSTRAINT tags_created_by_user_id_foreign FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
INSERT INTO users VALUES (42);
INSERT INTO tags VALUES (1, 42, NULL);
SQL
migrate release_partial \
    --path=database/migrations/2026_04_18_095959_prepare_legacy_tag_user_constraint.php \
    --path=database/migrations/2026_04_18_100000_add_created_by_user_id_to_tags_table.php
[[ "$("${sql[@]}" release_partial -e 'SELECT created_by_user_id FROM tags WHERE id=1')" == 42 ]]
"${sql[@]}" release_partial -e 'DELETE FROM users WHERE id=42'
[[ "$("${sql[@]}" release_partial -e 'SELECT COUNT(*) FROM tags WHERE created_by_user_id IS NULL AND used_by_user_id IS NULL')" == 1 ]]

# Retry with legacy constraint names and the party source constraint already removed.
"${sql[@]}" release_partial <<'SQL'
CREATE TABLE characters (id BIGINT UNSIGNED PRIMARY KEY);
CREATE TABLE guild_shadow_claims (
    character_id BIGINT UNSIGNED PRIMARY KEY,
    target_character_id BIGINT UNSIGNED NOT NULL,
    CONSTRAINT old_claim_source FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
    CONSTRAINT old_claim_target FOREIGN KEY (target_character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE TABLE constant_party_claim_links (character_id BIGINT UNSIGNED PRIMARY KEY);
CREATE TABLE guild_applications (
    shadow_character_id BIGINT UNSIGNED NULL,
    CONSTRAINT old_application_shadow FOREIGN KEY (shadow_character_id) REFERENCES characters(id) ON DELETE SET NULL
);
INSERT INTO characters VALUES (1), (2);
INSERT INTO guild_shadow_claims VALUES (1, 2);
INSERT INTO constant_party_claim_links VALUES (1);
INSERT INTO guild_applications VALUES (1);
SQL
migrate release_partial --path=database/migrations/2026_12_09_124625_preserve_claim_receipts_after_shadow_replacement.php
"${sql[@]}" release_partial -e 'DELETE FROM characters WHERE id = 1'
[[ "$("${sql[@]}" release_partial -e 'SELECT target_character_id FROM guild_shadow_claims WHERE character_id = 1')" == 2 ]]
[[ "$("${sql[@]}" release_partial -e 'SELECT character_id FROM constant_party_claim_links')" == 1 ]]
[[ "$("${sql[@]}" release_partial -e 'SELECT shadow_character_id FROM guild_applications')" == 1 ]]
"${sql[@]}" release_partial -e 'DELETE FROM characters WHERE id = 2'
[[ "$("${sql[@]}" release_partial -e 'SELECT COUNT(*) FROM guild_shadow_claims')" == 0 ]]
