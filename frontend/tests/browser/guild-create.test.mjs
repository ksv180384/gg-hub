import assert from 'node:assert/strict';
import { test } from 'node:test';
import { journal, origin } from './game-site.mjs';

const games = [
  {
    id: 4, name: 'Throne and Liberty', slug: 'tl',
    localizations: [
      { id: 1, name: 'Архив', is_active: false },
      { id: 3, name: 'Европа', is_active: true },
      { id: 7, name: 'Азия', is_active: true },
    ],
  },
  { id: 9, name: 'Другой мир', localizations: [{ id: 10, name: 'Север' }] },
];

async function fixture(t, { width = 1440, mainDomain = false } = {}) {
  const page = await journal(t, { member: true, width });
  if (mainDomain) {
    await page.route('**/api/v1/context', route => route.fulfill({ json: { data: { mode: 'main', game: null } } }));
  }
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
  const homeHeader = await appearance(page.getByRole('banner'));
  const homeSidebar = width >= 768 ? await appearance(sidebar) : null;
  await page.route('**/api/v1/games', route => route.fulfill({ json: { data: games } }));
  await page.route('**/api/v1/games/*/localizations/*/servers', route => {
    const loc = new URL(route.request().url()).pathname.split('/').at(-2);
    const servers = {
      3: [{ id: 6, name: 'Zenith' }, { id: 8, name: 'Talon' }],
      7: [{ id: 11, name: 'Vega' }],
      10: [{ id: 12, name: 'North' }],
    };
    return route.fulfill({ json: { data: servers[loc] } });
  });
  const requests = [];
  await page.route('**/api/v1/characters?**', route => {
    const query = new URL(route.request().url()).searchParams;
    if (!query.has('available_for_guild_leader')) return route.fallback();
    requests.push(Object.fromEntries(query));
    const server = Number(query.get('server_id'));
    const candidates = server === 11 ? [] : [{ id: server + 50, name: 'Лидер ' + server }];
    return route.fulfill({ json: { data: candidates } });
  });
  await page.route('**/api/v1/tags', route => route.fulfill({ json: { data: [
    { id: 31, name: 'PvE', created_by_user_id: null },
    { id: 32, name: 'Рейды', created_by_user_id: 9 },
  ] } }));
  await page.goto(origin + '/guilds/create');
  const form = page.getByRole('form', { name: 'Создание гильдии' });
  await form.getByRole('button', { name: 'PvE', exact: true }).waitFor();
  return { page, form, requests, appearance, sidebar, homeHeader, homeSidebar };
}

async function choose(page, form, field, name) {
  await form.getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test('guild creation requires sign-in and returns the guest to the requested page', async t => {
  const page = await journal(t);
  await page.goto(origin + '/guilds/create');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/guilds/create');
  assert.equal(await page.getByRole('form', { name: 'Создание гильдии' }).count(), 0);
});

test('guild creation uses the home shell, validates the form and submits only the chosen data', async t => {
  const { page, form, requests, appearance, sidebar, homeHeader, homeSidebar } = await fixture(t);
  assert.deepEqual(await appearance(page.getByRole('banner')), homeHeader);
  assert.deepEqual(await appearance(sidebar), homeSidebar);
  assert.equal(await form.getByRole('combobox', { name: 'Игра', exact: true }).count(), 0);
  assert.equal(await form.getByLabel('Локализация', { exact: true }).innerText(), 'Европа');
  assert.ok(await form.getByLabel('Персонаж', { exact: true }).isDisabled());

  const send = form.getByRole('button', { name: 'Создать гильдию' });
  assert.ok(await send.isDisabled());
  await choose(page, form, 'Сервер', 'Zenith');
  await choose(page, form, 'Персонаж', 'Лидер 6');
  assert.deepEqual(requests.at(-1), { game_id: '4', server_id: '6', available_for_guild_leader: '1' });
  const name = form.getByLabel('Название гильдии');
  await name.fill('   ');
  assert.ok(await send.isDisabled());
  await name.fill('  Дозор  ');
  await form.getByRole('button', { name: 'PvE', exact: true }).click();

  const bodies = [];
  await page.route('**/api/v1/guilds', route => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill(bodies.length === 1
      ? { status: 422, json: { message: 'Ошибка', errors: { name: ['Название занято.'] } } }
      : { status: 201, json: { data: { id: 71 } } });
  });
  await send.click();
  await form.getByText('Название занято.', { exact: true }).first().waitFor();
  assert.equal(await name.inputValue(), '  Дозор  ');
  assert.equal(await form.getByRole('button', { name: 'PvE' }).getAttribute('aria-pressed'), 'true');
  await page.route('**/api/v1/guilds/71/settings', route => route.fulfill({
    json: { data: {
      ...bodies.at(-1),
      id: 71,
      game_id: 4,
      members_count: 1,
      is_recruiting: false,
      my_permission_slugs: ['redaktirovanie-dannyx-gildii'],
    } },
  }));
  await name.fill('  Север  ');
  await send.click();
  await page.waitForURL('**/guilds/71/settings');
  const settings = page.getByRole('tabpanel', { name: 'Основные' });
  await settings.waitFor();
  assert.equal(await settings.getByLabel('Название гильдии').inputValue(), 'Север');
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1], {
    name: 'Север', localization_id: 3, server_id: 6, leader_character_id: 56, tag_ids: [31],
  });
});

test('switching localization, server and game discards stale options and resets the leader on mobile', async t => {
  const { page, form } = await fixture(t, { mainDomain: true, width: 390 });
  await choose(page, form, 'Сервер', 'Zenith');
  await choose(page, form, 'Персонаж', 'Лидер 6');
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  await page.route('**/api/v1/characters?*server_id=8&*', async route => {
    await delayed;
    return route.fulfill({ json: { data: [{ id: 58, name: 'Устаревший' }] } });
  });
  const pending = page.waitForRequest(req => new URL(req.url()).searchParams.get('server_id') === '8');
  await choose(page, form, 'Сервер', 'Talon');
  await pending;
  await choose(page, form, 'Локализация', 'Азия');
  assert.ok(await form.getByLabel('Персонаж', { exact: true }).isDisabled());
  await choose(page, form, 'Сервер', 'Vega');
  await form.getByText('На этом сервере нет подходящих персонажей.', { exact: false }).waitFor();
  const finished = page.waitForEvent('requestfinished', req => new URL(req.url()).searchParams.get('server_id') === '8');
  release();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await form.getByLabel('Персонаж', { exact: true }).isDisabled());
  await choose(page, form, 'Игра', 'Другой мир');
  assert.equal(await form.getByLabel('Локализация', { exact: true }).innerText(), 'Север');
  await choose(page, form, 'Сервер', 'North');
  await form.getByLabel('Персонаж', { exact: true }).click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Лидер 12']);
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('own tags can be removed after confirmation while shared tags remain selectable', async t => {
  const { page, form } = await fixture(t, { width: 375 });
  let deleted = 0;
  await page.route('**/api/v1/tags/32', route => {
    assert.equal(route.request().method(), 'DELETE');
    deleted++;
    return route.fulfill({ status: 204 });
  });
  assert.equal(await form.getByRole('button', { name: 'Удалить тег «PvE»' }).count(), 0);
  await form.getByRole('button', { name: 'Рейды', exact: true }).click();
  const remove = form.getByRole('button', { name: 'Удалить тег «Рейды»' });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Удалить тег «Рейды»?' });
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(deleted, 0);
  await remove.click();
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(deleted, 1);
  assert.equal(await form.getByRole('button', { name: 'Рейды', exact: true }).count(), 0);
  assert.ok(await form.getByRole('button', { name: 'PvE' }).isVisible());
});

test('a late server response cannot replace the list for the current localization after a retry', async t => {
  const { page, form } = await fixture(t);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const slowPath = '**/api/v1/games/4/localizations/7/servers';
  await page.route(slowPath, async route => {
    await held;
    return route.fulfill({ json: { data: [{ id: 11, name: 'Vega' }] } });
  });
  const slow = request => request.url().endsWith('/localizations/7/servers');
  const pending = page.waitForRequest(slow);
  await choose(page, form, 'Локализация', 'Азия');
  await pending;
  const euPath = '**/api/v1/games/4/localizations/3/servers';
  await page.route(euPath, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await choose(page, form, 'Локализация', 'Европа');
  await form.getByRole('alert').filter({ hasText: 'Не удалось загрузить серверы.' }).waitFor();
  await form.getByRole('button', { name: 'Повторить' }).click();
  await choose(page, form, 'Сервер', 'Zenith');
  const finished = page.waitForEvent('requestfinished', slow);
  release();
  await finished;
  await form.getByLabel('Сервер', { exact: true }).click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Zenith', 'Talon']);
});
