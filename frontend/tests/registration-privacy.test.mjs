import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { createPinia } from 'pinia';
import { createServer } from 'vite';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';

const root = new URL('..', import.meta.url);
let server;

before(async () => {
  server = await createServer({
    configFile: false,
    root: fileURLToPath(root),
    plugins: [vue()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    cacheDir: 'node_modules/.vite-registration-tests',
  });
});

after(async () => {
  await server?.close();
});

test('both account creation paths show the documents before the relevant action', async () => {
  for (const [form, action] of [['RegisterForm', 'Зарегистрироваться'], ['LoginForm', 'Войти через Яндекс']]) {
    const { default: component } = await server.ssrLoadModule('/src/pages/auth/components/' + form + '.vue');
    const app = createSSRApp(component);
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component }],
    });
    await router.push('/');
    app.use(createPinia());
    app.use(router);
    const html = await renderToString(app);
    for (const url of ['/legal/terms.html', '/legal/privacy.html']) {
      const index = html.indexOf('href="' + url + '"');
      assert.ok(index >= 0 && html.indexOf(action) > index, form + ' ' + url);
    }
    assert.doesNotMatch(html, /условия почтовых рассылок|согласие на обработку|рекламных сообщений/i);
    if (form === 'RegisterForm') assert.doesNotMatch(html, /type="checkbox"/);
    if (form === 'LoginForm') assert.match(html, /при первом входе через Яндекс он будет создан/);
  }
});

test('the public privacy document is readable without JS and carries a crawler directive', async () => {
  const privacy = await readFile(new URL('public/legal/privacy.html', root), 'utf8');
  const terms = await readFile(new URL('public/legal/terms.html', root), 'utf8');
  const robots = await readFile(new URL('public/robots.txt', root), 'utf8');
  assert.match(privacy, /<meta name="robots" content="noindex, nosnippet">/);
  assert.match(privacy, /Оператор сервиса GG Hub — [А-ЯЁ][а-яё-]+ [А-ЯЁ][а-яё-]+ [А-ЯЁ][а-яё-]+\./u);
  assert.match(privacy, /id="cookies"/);
  assert.match(privacy, /id="history-retention"/);
  assert.match(terms, /href="\/legal\/privacy\.html#history-retention"/);
  assert.match(privacy, /href="\/#cookie-settings"/);
  assert.match(privacy, /mailto:support@gg-hub\.ru/);
  assert.doesNotMatch(privacy, /<script\b/i);
  assert.doesNotMatch(robots, /Disallow:\s*\/(legal)?\s*$/im);
  assert.match(terms, /очистка тестовых данных/);
  assert.match(terms, /href="\/legal\/privacy\.html"/);
});

for (const document of ['terms', 'privacy']) {
  test(`the ${document} document states the retention periods for history, transfers and files`, async () => {
    const html = await readFile(new URL(`public/legal/${document}.html`, root), 'utf8');
    const text = html.replace(/\s+/gu, ' ');
    const history = text.match(/История гильдии[^.]+хранятся 3 календарных месяца\./u)?.[0] ?? '';

    for (const category of ['рейдов', 'аукциона', 'событий гильдии', '«Мои КП»']) {
      assert.ok(history.includes(category), category);
    }
    assert.doesNotMatch(history, /ДКП/u);
    assert.match(text, /Операции ДКП хранятся 1 год со дня записи/u);
    assert.match(text, /Журнал ДКП не содержит файловых вложений/u);
    assert.match(text, /Заявки и приглашения хранятся 3 календарных месяца со дня отправки/u);
    assert.match(text, /Прикреплённые к отчётам файлы хранятся 3 календарных месяца со дня создания отчёта/u);
    assert.match(text, /выдачи предметов из хранилищ гильдии и КП[^.]+\. Записи о выдаче, её изменении и отмене хранятся 1 год со дня создания каждой записи/u);
    assert.match(text, /Форма выдачи не принимает вложения/u);
  });
}

test('declining browser storage still lets the account pages initialise the theme', async () => {
  const { useThemeStore } = await server.ssrLoadModule('/src/stores/theme.ts');
  const theme = useThemeStore(createPinia());
  Object.defineProperty(globalThis, 'window', {
    value: {
      location: { hostname: 'gg-hub.local' },
      get localStorage() { throw new Error('Storage denied'); },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: { set cookie(_value) { throw new Error('Cookies denied'); } },
    configurable: true,
  });
  try {
    theme.init();
    assert.equal(theme.preference, 'system');
    theme.setPreference('dark');
    assert.equal(theme.isDark, true);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
