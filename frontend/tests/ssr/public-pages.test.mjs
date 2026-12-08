import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';

const games = [
  { id: 1, slug: 'tl', name: 'Throne and Liberty', description: 'Мир Солисиума', is_active: true },
  { id: 2, slug: 'aion2', name: 'Aion 2', description: 'Мир Атреи', is_active: true },
];
const guilds = games.map((game, i) => ({
  id: game.id, name: ['Север', 'Восток'][i], game,
  about_text: i === 0 ? '<p>Собираемся на осады &amp; рейды.</p>' : null,
  description: i === 0 ? null : 'Гильдия для ночных рейдов.',
  is_recruiting: i === 0, tags: [], application_form_fields: [],
}));
const posts = games.map((game, i) => ({
  id: game.id, game_name: game.name, game_slug: game.slug,
  title: i === 0 ? 'Гайд по осаде' : null, preview: '<p><br></p>',
  body: '<p>' + ['Захват ворот &amp; башен', 'Полёт над Атреей'][i] + '</p>',
}));

function apiResponse(path, query, host) {
  const game = games.find(item => host === item.slug + '.gg-hub.ru');
  if (path === '/context') return { mode: game ? 'game' : 'main', game: game ?? null };
  if (path === '/games/catalog') return games;
  if (path === '/guilds') {
    return guilds.filter(guild =>
      (!query.has('game_id') || guild.game.id === Number(query.get('game_id'))) &&
      (!query.has('name') || guild.name === query.get('name')),
    );
  }
  const [, resource, id, child] = path.split('/');
  if (resource === 'guilds') return guilds.find(item => item.id === Number(id));
  if (resource === 'posts') return posts.find(item => item.id === Number(id));
  if (resource === 'games' && child === 'journal-posts') return posts.filter(item => item.id === Number(id));
}

let api;
let server;
let port;
before(async () => {
  api = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace('/api/v1', '');
    const data = apiResponse(path, url.searchParams, req.headers['x-site-host']);
    const status = path === '/posts/503' ? 500 : data === undefined ? 404 : 200;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data === undefined ? { message: 'Unavailable' } : { data }));
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', VITE_SSR_API_ORIGIN: 'http://127.0.0.1:' + api.address().port },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  for await (const line of createInterface({ input: server.stdout })) {
    const match = line.match(/\[ssr\] prod http:\/\/0\.0\.0\.0:(\d+)/);
    if (match) {
      port = Number(match[1]);
      break;
    }
  }
  assert.ok(port, 'The SSR server must start');
}, { timeout: 30000 });

after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  if (api?.listening) await new Promise(resolve => api.close(resolve));
});

async function readPage(path, slug) {
  const host = (slug ? slug + '.' : '') + 'gg-hub.ru';
  const req = http.get({ host: '127.0.0.1', port, path, headers: { Host: host, 'X-Forwarded-Proto': 'https' } });
  const [res] = await once(req, 'response');
  res.setEncoding('utf8');
  let html = '';
  for await (const chunk of res) html += chunk;
  const [head, rawBody = ''] = html.split('</head>');
  return {
    status: res.statusCode,
    location: res.headers.location,
    title: head.match(/<title>([^<]+)<\/title>/)?.[1],
    description: head.match(/<meta name="description" content="([^"]+)"/)?.[1],
    canonical: head.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
    head,
    body: rawBody.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''),
  };
}

test('concurrent public requests return distinct metadata and readable content in the initial HTML', async () => {
  const pages = await Promise.all([
    readPage('/games'), readPage('/', 'tl'), readPage('/', 'aion2'),
    readPage('/guilds'), readPage('/guilds', 'tl'),
    readPage('/guilds/1/info', 'tl'), readPage('/guilds/2/info', 'aion2'),
    readPage('/guilds/2/application-form', 'aion2'),
    readPage('/posts/1', 'tl'), readPage('/posts/2', 'aion2'),
  ]);
  const [catalog, journal, otherJournal, directory, filtered, profile, otherProfile, form, post, untitled] = pages;
  for (const page of pages) {
    assert.equal(page.status, 200, page.title);
    assert.match(page.head, /name="robots" content="index, follow/);
    assert.equal((page.head.match(/<title>/g) || []).length, 1);
    assert.equal((page.head.match(/name="description"/g) || []).length, 1);
    assert.ok(page.title && page.description && page.canonical);
    assert.match(page.body, /<h1\b/);
  }
  for (const key of ['title', 'description', 'canonical']) {
    assert.equal(new Set(pages.map(page => page[key])).size, pages.length, key);
  }
  assert.match(catalog.body, /href="https:\/\/tl\.gg-hub\.ru\/?"/);
  assert.match(catalog.body, />Aion 2<\/h2>/);
  assert.match(journal.body, /Мир Солисиума/);
  assert.match(journal.body, /href="\/posts\/1"/);
  assert.match(otherJournal.body, /Мир Атреи/);
  assert.doesNotMatch(otherJournal.body, /Гайд по осаде/);
  assert.match(directory.body, /Восток<\/h2>/);
  assert.match(filtered.body, /Север<\/h2>/);
  assert.doesNotMatch(filtered.body, /Восток<\/h2>/);
  assert.match(profile.body, /Собираемся на осады &amp; рейды/);
  assert.match(otherProfile.description, /Восток/);
  assert.match(otherProfile.body, /Гильдия для ночных рейдов/);
  assert.match(form.description, /Набор в гильдию сейчас закрыт/);
  assert.match(post.description, /Захват ворот &amp; башен/);
  assert.match(post.body, /Захват ворот &amp; башен/);
  assert.match(untitled.title, /Публикация №2/);
  assert.match(untitled.body, /Полёт над Атреей/);
});

test('the landing and three guild directories expose their own search metadata in the first HTML', async () => {
  const cases = [
    {
      path: '/',
      title: 'Набор в гильдию MMORPG и приём заявок | GG Hub',
      description: 'Откройте набор в гильдию, настройте анкету и обсуждайте заявки с офицерами. Перенесите состав из Excel, собирайте рейды и ведите учёт ДКП на GG Hub.',
      heading: 'Откройте набор в гильдию и принимайте заявки',
    },
    {
      path: '/guilds',
      title: 'Поиск гильдии в MMORPG по игре и серверу | GG Hub',
      description: 'Выберите игру, локализацию и сервер, чтобы найти гильдию с открытым набором. Прочитайте условия вступления в карточке и подайте заявку своим персонажем.',
      heading: 'Поиск гильдии по игре и серверу',
    },
    {
      path: '/guilds',
      slug: 'tl',
      title: 'Гильдии Throne and Liberty — поиск по серверу | GG Hub',
      description: 'Как найти гильдию в Throne and Liberty на своём сервере? Выберите локализацию и сервер, включите фильтр «Открытый набор» и откройте анкету подходящей гильдии.',
      heading: 'Гильдии Throne and Liberty',
    },
    {
      path: '/guilds',
      slug: 'aion2',
      title: 'Легионы Aion 2 — каталог по серверам | GG Hub',
      description: 'Ищете легион в Айон 2? Выберите свой сервер, посмотрите статус набора и уточните фракцию и условия вступления. Лидеры могут разместить в каталоге свой легион.',
      heading: 'Легионы Aion 2',
    },
  ];
  await Promise.all(cases.map(async ({ path, slug, title, description, heading }) => {
    const page = await readPage(path, slug);
    assert.equal(page.status, 200);
    assert.equal(page.canonical, `https://${slug ? slug + '.' : ''}gg-hub.ru${path}`);
    assert.equal(page.title, title);
    assert.equal(page.description, description);
    assert.ok(page.head.includes(`property="og:title" content="${title}"`));
    assert.ok(page.head.includes(`property="og:description" content="${description}"`));
    const headings = [...page.body.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/gs)];
    assert.deepEqual(headings.map(match => match[1].trim()), [heading]);
    if (path === '/') {
      assert.match(page.body, /href="\/guilds"/);
      assert.match(page.body, /href="https:\/\/tl\.gg-hub\.ru\/guilds"/);
      assert.match(page.body, /href="https:\/\/aion2\.gg-hub\.ru\/guilds"/);
    }
    if (slug === 'aion2') {
      assert.match(page.body, /Разместить легион/);
      assert.match(page.body, /Показано легионов/);
      assert.match(page.body, /Восток<\/h2>/);
      assert.doesNotMatch(page.body, /Север<\/h2>/);
    }
  }));
});

test('robots.txt allows Yandex to crawl and names the sitemap on the requested host', async () => {
  for (const slug of [undefined, 'tl', 'aion2']) {
    const host = (slug ? slug + '.' : '') + 'gg-hub.ru';
    const robots = await readPage('/robots.txt', slug);
    assert.equal(robots.status, 200);
    assert.equal(robots.head.trim(), 'User-agent: *\nAllow: /\n\nSitemap: https://' + host + '/sitemap.xml');
  }
});

test('directory query filters apply without JS and retain the unfiltered canonical', async () => {
  const page = await readPage('/guilds?name=' + encodeURIComponent('Восток'));
  assert.match(page.body, /Восток<\/h2>/);
  assert.doesNotMatch(page.body, /Север<\/h2>/);
  assert.equal(page.canonical, 'https://gg-hub.ru/guilds');
  assert.equal(page.title, 'Поиск гильдии в MMORPG по игре и серверу | GG Hub');
});

test('alternate post URLs redirect and unavailable resources return genuine error responses', async () => {
  const alias = await readPage('/posts/1');
  assert.equal(alias.status, 301);
  assert.equal(alias.location, 'https://tl.gg-hub.ru/posts/1');
  const form = await readPage('/guilds/2/application-form');
  assert.equal(form.canonical, 'https://aion2.gg-hub.ru/guilds/2/application-form');
  for (const path of ['/posts/404', '/posts/missing', '/guilds/404/info', '/guilds/404/application-form']) {
    const page = await readPage(path, 'tl');
    assert.equal(page.status, 404, path);
    assert.match(page.head, /name="robots" content="noindex/);
    assert.match(page.body, /Страница не найдена/);
  }
  assert.equal((await readPage('/posts/503', 'tl')).status, 503);
});
