#!/bin/sh
set -eu

# All three images share the same verified CLI archive in the BuildKit cache.
archive=/var/cache/gg-npm/npm-12.2.3.tgz
checksum=fa0711dd513fa1386bbad3962a292cb813461cb57dedf07d6eb7efe76dffe897
verify() { echo "$checksum  $1" | sha256sum -c -; }

if ! verify "$archive" >/dev/null 2>&1; then
    NODE_USE_ENV_PROXY=1 node --input-type=module - "$archive.part" <<'JS'
    import { writeFile } from "node:fs/promises";
    import { setTimeout as delay } from "node:timers/promises";
    const url = "https://registry.npmjs.org/npm/-/npm-12.2.3.tgz";
    for (let attempt = 1; ; attempt++) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
            if (!response.ok) throw Error(url + " HTTP " + response.status);
            await writeFile(process.argv[2], Buffer.from(await response.arrayBuffer()));
            break;
        } catch (error) {
            if (attempt === 5) throw error;
            console.error("Retrying npm download:", error.message);
            await delay(attempt * 2000);
        }
    }
JS
    verify "$archive.part"
    mv "$archive.part" "$archive"
fi
rm -rf /usr/local/lib/node_modules/npm
mkdir -p /usr/local/lib/node_modules/npm
tar -xzf "$archive" -C /usr/local/lib/node_modules/npm --strip-components=1
