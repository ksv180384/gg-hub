import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/shared/lib/cookiePreferences.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function storage() {
  return Object.defineProperty({ _ym_uid: 'old', theme: 'dark' }, 'removeItem', {
    value(key) {
      delete this[key];
    },
  });
}

function browser({ host = 'gg-hub.ru', initial = {}, blocked = false } = {}) {
  const cookies = new Map(Object.entries(initial));
  const writes = [];
  const scripts = [];
  const window = {
    location: {
      hostname: host,
      origin: 'https://' + host,
      protocol: 'https:',
      pathname: '/posts/17',
      search: '?email=personal@example.test',
      reload() { this.reloaded = true; },
    },
    localStorage: storage(),
    sessionStorage: storage(),
  };
  const document = {
    referrer: 'https://example.test/path?secret=private',
    get cookie() {
      if (blocked) throw new Error('Cookies are blocked');
      return Array.from(cookies, ([key, value]) => key + '=' + value).join('; ');
    },
    set cookie(header) {
      if (blocked) throw new Error('Cookies are blocked');
      writes.push(header);
      const [name, value] = header.split(';')[0].split('=');
      if (header.includes('Max-Age=0')) cookies.delete(name);
      else cookies.set(name, value);
    },
    createElement(tag) {
      assert.equal(tag, 'script');
      return { remove() { this.removed = true; } };
    },
    head: { appendChild: (script) => scripts.push(script) },
  };
  const api = {};
  vm.runInNewContext(outputText, { window, document, URL, exports: api });
  return { ...api, window, cookies, scripts, writes };
}

test('initial, obsolete, invalid and declined choices never request the counter', () => {
  for (const value of [undefined, 'yes', 'necessary']) {
    const b = browser({ initial: {
      'gg-cookie-choice-v0': 'analytics',
      ...(value && { 'gg-cookie-choice-v1': value }),
    } });
    b.applyCookieChoice(b.readCookieChoice());
    assert.equal(b.scripts.length, 0);
    assert.equal(b.window.disableYaCounter108400591, true);
  }
});

test('an explicit grant survives navigation and starts one counter on production domains', () => {
  for (const host of ['gg-hub.ru', 'game.gg-hub.ru']) {
    const b = browser({ host });
    assert.equal(b.saveCookieChoice('analytics'), true);
    assert.match(b.writes[0], /Max-Age=15552000/);
    assert.match(b.writes[0], /Domain=gg-hub\.ru; Secure/);
    const nextPage = browser({ host, initial: Object.fromEntries(b.cookies) });
    nextPage.applyCookieChoice(nextPage.readCookieChoice());
    nextPage.applyCookieChoice(nextPage.readCookieChoice());
    assert.equal(nextPage.scripts.length, 1);
    const [tag] = nextPage.scripts;
    assert.equal(new URL(tag.src).hostname, 'mc.yandex.ru');
    tag.onload();
    const [[id, command, config]] = nextPage.window.ym.a;
    assert.equal(id, 108400591);
    assert.equal(command, 'init');
    assert.equal(config.url, 'https://' + host + '/posts/17');
    assert.equal(config.referrer, 'https://example.test');
    assert.equal(config.webvisor, false);
    assert.equal(config.clickmap, false);
  }
});

test('local development and unrelated hosts never request production analytics', () => {
  for (const host of ['localhost', 'game.gg-hub.local', 'fakegg-hub.ru', 'gg-hub.ru.example']) {
    const b = browser({ host });
    b.saveCookieChoice('analytics');
    b.applyCookieChoice(b.readCookieChoice());
    assert.equal(b.scripts.length, 0);
  }
});

test('withdrawal stops the active counter and clears only analytics data', () => {
  const b = browser({ initial: { _ym_uid: 'old', 'gg-theme-prepaint': 'dark' } });
  b.saveCookieChoice('analytics');
  b.applyCookieChoice(b.readCookieChoice());
  b.scripts[0].onload();
  b.saveCookieChoice('necessary');
  b.applyCookieChoice(b.readCookieChoice());
  assert.equal(b.window.disableYaCounter108400591, true);
  assert.equal(b.window.location.reloaded, true);
  assert.equal(b.scripts[0].removed, true);
  assert.equal(b.readCookieChoice(), 'necessary');
  assert.equal(b.cookies.has('_ym_uid'), false);
  assert.equal(b.cookies.get('gg-theme-prepaint'), 'dark');
  for (const store of [b.window.localStorage, b.window.sessionStorage]) {
    assert.equal(store._ym_uid, undefined);
    assert.equal(store.theme, 'dark');
  }
});

test('a pending download cannot initialise after consent changes in another tab', () => {
  const b = browser();
  b.saveCookieChoice('analytics');
  b.applyCookieChoice(b.readCookieChoice());
  b.cookies.delete('gg-cookie-choice-v1');
  b.scripts[0].onload();
  assert.equal(b.window.ym.a.length, 0);
});

test('blocked browser storage leaves analytics off', () => {
  const b = browser({ blocked: true });
  assert.equal(b.saveCookieChoice('analytics'), false);
  assert.equal(b.readCookieChoice(), null);
  b.applyCookieChoice(b.readCookieChoice());
  assert.equal(b.scripts.length, 0);
});

test('HTML and its noscript fallback contain no independent tracker', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /mc\.yandex|metrika\/tag|108400591/i);
});
