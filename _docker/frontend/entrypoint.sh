#!/bin/sh
set -eu

# Bind mounts keep the source and a named node_modules volume across releases.
# Write the stamp last so an interrupted installation is retried on the next start.
stamp=node_modules/.gg-package-lock
runtime=$(node -p '[process.version, process.platform, process.arch, process.report.getReport().header.glibcVersionRuntime || "musl"].join("/")')
expected="$runtime $(npm --version) $(sha256sum package.json package-lock.json)"
if [ "$(cat "$stamp" 2>/dev/null || true)" != "$expected" ]; then
    npm ci --include=dev --no-audit --no-fund
    printf '%s\n' "$expected" > "$stamp"
fi

exec "$@"
