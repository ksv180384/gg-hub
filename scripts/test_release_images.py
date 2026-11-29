"""Exercise the actual pull-only deployment with loopback registry, private network and temporary MariaDB."""
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
REGISTRY = "registry:3@sha256:82f6ff4a7f982960c8aa51617fea3aabc485df6e55cce80d22deb1de36f1bc3c"
SERVICES = ("gg-php_8.4", "gg-frontend", "socket-server-nodejs", "gg-nginx")
KINDS = ("php", "frontend", "socket", "nginx")


def run(*args, cwd=ROOT, env=None, capture=False):
    result = subprocess.run(args, cwd=cwd, env=env, text=True, check=True, stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else None


def prepare(root, prefix, revision, project):
    for file in ("docker-compose.yml", "compose.production.yml", "scripts/deploy-prod.sh", "scripts/release_status.py",
                 "scripts/check-release-health.mjs", "_docker/nginx/prod.conf", "_docker/php/php.ini"):
        (root / file).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / file, root / file)
    (root / "_docker/mailserver").mkdir()
    (root / "_docker/mailserver/mailserver.env").touch()
    (root / "backend/public").mkdir(parents=True)
    (root / "backend/public/yandex_88d6d7e7c1fc5dcc.html").write_text("host verification")
    for subdir in ("framework/cache/data", "framework/sessions", "framework/views", "logs", "app/public", "app/private"):
        path = root / "backend/storage" / subdir
        path.mkdir(parents=True, exist_ok=True)
        path.chmod(0o777)
    (root / "backend/storage/app/public/ci-upload.txt").write_text("existing upload")
    (root / "backend/.env").write_text(
        "APP_ENV=production\nAPP_DEBUG=false\nAPP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n"
        "DB_CONNECTION=mysql\nDB_HOST=gg-mariadb\nDB_DATABASE=gg\nDB_USERNAME=root\nDB_PASSWORD=disposable\n")
    (root / ".env").write_text(
        "NGINX_CONFIG=prod.conf\nNGINX_TO_PORT=80\nNGINX_FROM_PORT=80\nNGINX_TO_PORT_SSL=443\n"
        "NGINX_FROM_PORT_SSL=443\nDB_TO_PORT=3306\nDB_FROM_PORT=3306\nMYSQL_USER=gg\nMYSQL_PASSWORD=disposable\n"
        "NODE_ENV=production\nCHOKIDAR_USEPOLLING=false\nSOCKET_SERVER_INTERNAL_TOKEN=test-only\n"
        "VITE_SSR_API_ORIGIN=http://gg-nginx\n")
    cert = root / "certbot/conf"
    live = cert / "live/gg-hub.ru"
    live.mkdir(parents=True)
    (root / "certbot/www").mkdir()
    (cert / "options-ssl-nginx.conf").touch()
    run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=gg-hub.ru",
        "-keyout", live / "privkey.pem", "-out", live / "fullchain.pem")
    run("openssl", "genpkey", "-genparam", "-algorithm", "DH", "-pkeyopt", "group:ffdhe2048",
        "-out", cert / "ssl-dhparams.pem")

    env = dict(os.environ, GG_IMAGE_PREFIX=prefix, GG_RELEASE_SHA=revision, COMPOSE_PROJECT_NAME=project,
               GIT_DIR=run("git", "rev-parse", "--absolute-git-dir", capture=True))
    compose = ("docker", "compose", "-f", "docker-compose.yml", "-f", "compose.production.yml")
    model = json.loads(run(*compose, "config", "--format", "json", cwd=root, env=env, capture=True))
    assert model["services"]["gg-frontend"]["environment"]["VITE_SSR_API_ORIGIN"] == "http://gg-nginx:81"
    model["services"] = {name: model["services"][name] for name in (*SERVICES, "gg-mariadb")}
    # Preserve release mounts, config and commands. Isolate only host ports, names and database storage.
    for service in model["services"].values():
        for key in ("ports", "container_name", "restart"):
            service.pop(key, None)
    # Exercise SSR under a VPS-sized limit. A Vite build at startup would exceed it.
    model["services"]["gg-frontend"]["mem_limit"] = "384m"
    model["services"]["gg-frontend"]["cpus"] = 1
    database = model["services"]["gg-mariadb"]
    database.pop("volumes")
    database["tmpfs"] = ["/var/lib/mysql"]
    if "GG_TEST_DB_IMAGE" in os.environ:
        database["image"] = os.environ["GG_TEST_DB_IMAGE"]
    model["networks"] = {"gg": {"internal": True}}
    model.pop("volumes", None)
    (root / "docker-compose.yml").write_text(json.dumps(model))
    (root / "compose.production.yml").write_text("services: {}\n")
    return compose, env


def verify(root, prefix, revision, project):
    compose, env = prepare(root, prefix, revision, project)

    def dc(*args, capture=False):
        return run(*compose, *args, cwd=root, env=env, capture=capture)

    try:
        dc("up", "-d", "--no-deps", "gg-mariadb")
        for _ in range(90):
            try:
                dc("exec", "-T", "gg-mariadb", "healthcheck.sh", "--connect", "--innodb_initialized")
                break
            except subprocess.CalledProcessError:
                time.sleep(1)
        else:
            raise RuntimeError("Disposable MariaDB failed to start")
        db_cli = ("exec", "-T", "gg-mariadb", "mariadb", "-uroot", "-pdisposable", "-N", "gg", "-e")
        dc(*db_cli, "CREATE TABLE ci_existing_data (id INT PRIMARY KEY); INSERT INTO ci_existing_data VALUES (42)")
        run("bash", "scripts/deploy-prod.sh", cwd=root, env=env)
        # Use the former HTTP address for one probe and verify the actual nginx redirect is reported.
        probe = subprocess.run(
            [*compose, "exec", "-T", "-e", "VITE_SSR_API_ORIGIN=http://gg-nginx", "gg-frontend",
             "node", "--input-type=module"],
            cwd=root, env=env, input=(root / "scripts/check-release-health.mjs").read_text(),
            text=True, capture_output=True,
        )
        assert probe.returncode == 1, probe
        assert probe.stderr.strip() == (
            "API http://gg-nginx/api/v1/games/catalog — HTTP 301 → https://gg-nginx/api/v1/games/catalog"
        ), probe.stderr
        dc("exec", "-T", "gg-frontend", "node", "--input-type=module", "-e", """
            import assert from 'node:assert/strict';
            import https from 'node:https';
            import fs from 'node:fs';
            const get = path => new Promise((resolve, reject) => {
                https.get({ hostname: 'gg-nginx', servername: 'gg-hub.ru', path,
                    headers: { Host: 'gg-hub.ru' }, rejectUnauthorized: false }, res => {
                    const chunks = [];
                    res.on('data', chunk => chunks.push(chunk));
                    res.on('end', () => res.statusCode === 200 ? resolve(Buffer.concat(chunks)) : reject(Error(path + ': ' + res.statusCode)));
                }).on('error', reject);
            });
            const html = (await get('/games')).toString();
            assert.match(html, /<h1\\b/i);
            const asset = html.match(/(?:src|href)="(\\/assets\\/[^"]+\\.js)"/)[1];
            assert.deepEqual(await get(asset), fs.readFileSync('dist/client' + asset));
            assert.equal((await get('/storage/ci-upload.txt')).toString(), 'existing upload');
            assert.equal((await get('/yandex_88d6d7e7c1fc5dcc.html')).toString(), 'host verification');
        """)
        repeat = run("bash", "scripts/deploy-prod.sh", cwd=root, env=env, capture=True)
        assert "Nothing to migrate" in repeat, repeat
        assert dc(*db_cli, "SELECT id FROM ci_existing_data", capture=True) == "42"
        print("Verified repeated deployment, existing database row, uploaded file and matching HTTPS assets.", flush=True)
    finally:
        dc("down", "-v", "--remove-orphans")


def main():
    revision = run("git", "rev-parse", "HEAD", capture=True)
    source = os.environ["IMAGE_PREFIX"]
    project = "ggcitest" + secrets.token_hex(5)
    registry_image = os.environ.get("GG_TEST_REGISTRY_IMAGE", REGISTRY)
    # Docker performs push/pull in the daemon's network namespace. Publish only on its loopback.
    registry = run("docker", "run", "-d", "--network", "host",
                   "-e", "REGISTRY_HTTP_ADDR=127.0.0.1:0", "-e", "REGISTRY_HTTP_DEBUG_ADDR=127.0.0.1:0",
                   "-e", "OTEL_TRACES_EXPORTER=none", registry_image, capture=True)
    tags = []
    try:
        for _ in range(30):
            log = subprocess.check_output(["docker", "logs", registry], text=True, stderr=subprocess.STDOUT)
            address = re.search(r"listening on (127\.0\.0\.1:\d+)", log)
            if address:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Disposable registry failed to start")
        prefix = f"{address.group(1)}/gg-hub"
        for kind in KINDS:
            tag = f"{prefix}/{kind}:sha-{revision}"
            run("docker", "tag", f"{source}/{kind}:sha-{revision}", tag)
            tags.append(tag)
            run("docker", "push", tag)
            run("docker", "image", "rm", tag)
        with tempfile.TemporaryDirectory(prefix=project, ignore_cleanup_errors=True) as temp:
            verify(Path(temp), prefix, revision, project)
    finally:
        run("docker", "rm", "-fv", registry)
        for tag in tags:
            subprocess.run(["docker", "image", "rm", tag], check=False)


if __name__ == "__main__":
    main()
