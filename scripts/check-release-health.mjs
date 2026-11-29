async function check(service, url, accept, valid) {
    try {
        const response = await fetch(url, {
            headers: { Accept: accept },
            redirect: 'manual',
            signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
            const location = response.headers.get('location');
            const target = location && new URL(location, url);
            const redirect = target ? ` → ${target.origin}${target.pathname}` : '';
            return `${service} ${url} — HTTP ${response.status}${redirect}`;
        }
        if (!await valid(response)) {
            return `${service} ${url} — неожиданный формат ответа`;
        }
    } catch (error) {
        const reason = error instanceof SyntaxError ? 'некорректный JSON' : error.cause?.code || error.message;
        return `${service} ${url} — ${reason}`;
    }
}

const errors = await Promise.all([
    check('API', new URL('/api/v1/games/catalog', process.env.VITE_SSR_API_ORIGIN), 'application/json', async response => {
        const games = await response.json();
        return Array.isArray(games?.data ?? games);
    }),
    check('SSR', 'http://127.0.0.1:3008/games', 'text/html', async response => /<h1\b/i.test(await response.text())),
    check('Socket.IO', 'http://socket-server-nodejs:3007/socket.io/?EIO=4&transport=polling', 'text/plain',
        async response => (await response.text()).startsWith('0{')),
]);

for (const error of errors.filter(Boolean)) {
    console.error(error);
    process.exitCode = 1;
}
