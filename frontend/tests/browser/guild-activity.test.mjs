import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/activity';
const endpoint = '**/api/v1/guilds/8/activity*';
const guild = { id: 8, name: 'Северный ветер', logo_card_url: '/assets/images/1.webp' };
const entries = [
  {
    id: 41,
    category: 'storage',
    description: 'Выдан Клинок ветра',
    actor: { name: 'Луна' },
    created_at: '2026-05-11T21:15:00Z',
  },
  {
    id: 40,
    category: 'roulette',
    description: 'Запущен розыгрыш',
    actor: null,
    created_at: '2026-05-11T20:30:00Z',
  },
  {
    id: 39,
    category: 'storage',
    description: 'Добавлен Клинок ветра',
    actor: { name: 'Луна' },
    created_at: '2026-05-11T19:30:00Z',
  },
];

function respond(route, data, page = 1, hasMorePages = false) {
  return route.fulfill({
    json: { data, meta: { current_page: page, per_page: 3, has_more_pages: hasMorePages } },
  });
}

function waitForQuery(page, matches) {
  return page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === '/api/v1' + path && matches(url.searchParams);
  });
}

test('an invitation join shows the inviter alongside the accepting user', async t => {
  const page = await sitePage(t, { member: true });
  const joined = {
    id: 45,
    category: 'members',
    action: 'member.joined',
    description: 'Персонаж «Искра» вступил в гильдию по приглашению.',
    actor: { name: 'Игрок Искры' },
    metadata: { invited_by_character_name: 'Север' },
    created_at: '2026-05-11T21:15:00Z',
  };
  const application = {
    ...joined,
    id: 44,
    description: 'В гильдию вступил персонаж «Луна».',
    metadata: null,
  };
  await page.route(endpoint, route => respond(route, [joined, application]));
  await page.goto(origin + path);
  const invitationRow = page.getByRole('listitem').filter({ hasText: joined.description });
  await invitationRow.getByText('Пригласил персонаж «Север».', { exact: true }).waitFor();
  assert.ok(await invitationRow.getByText('Игрок Искры', { exact: true }).isVisible());
  const applicationRow = page.getByRole('listitem').filter({ hasText: application.description });
  await applicationRow.waitFor();
  assert.equal(await applicationRow.getByText(/Пригласил персонаж/).count(), 0);
});

test('history uses the home shell and groups entries by the member’s local day; filters and paging work together', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  let guildRequests = 0;
  await page.route('**/api/v1/guilds/8', route => {
    guildRequests++;
    return route.fulfill({ json: { data: guild } });
  });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: {
      id: 9,
      name: 'Луна',
      email: 'luna@example.test',
      guild_ids: [8],
      theme_preference: 'dark',
      timezone: 'Europe/Moscow',
    },
  }));
  await page.route(endpoint, route => {
    const query = new URL(route.request().url()).searchParams;
    const pageNumber = Number(query.get('page') || 1);
    const filtered = entries.filter(entry =>
      (!query.has('category') || entry.category === query.get('category'))
      && (!query.has('search') || entry.description.includes(query.get('search')))
      && (!query.has('actor_name') || entry.actor?.name === query.get('actor_name')),
    );
    const data = pageNumber === 2
      ? [{ ...entries[0], id: 38, description: 'Ранее выдан Клинок ветра' }]
      : filtered;
    return respond(route, data, pageNumber, pageNumber === 1);
  });
  const shell = () => Promise.all([
    page.getByRole('banner'),
    page.getByLabel('Боковое меню', { exact: true }),
  ].map(locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor])));
  await page.goto(origin);
  await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
  const homeShell = await shell();
  await page.goto(origin + path);
  const history = page.getByRole('region', { name: 'История гильдии', exact: true });
  await history.getByText(entries[0].description).waitFor();
  const identity = history.getByRole('link', { name: 'О гильдии «Северный ветер»' });
  await identity.getByText(guild.name, { exact: true }).waitFor();
  const logo = identity.locator('img');
  await logo.waitFor();
  assert.equal(await logo.getAttribute('src'), guild.logo_card_url);
  assert.equal(await identity.getAttribute('href'), '/guilds/8/info');
  assert.ok(await identity.evaluate(link => {
    const header = link.closest('header');
    return Math.abs(header.getBoundingClientRect().right - link.getBoundingClientRect().right) < 1;
  }));
  assert.deepEqual(await shell(), homeShell);
  const firstDay = history.getByRole('region', { name: /12 мая/ });
  await firstDay.getByText(entries[0].description).waitFor();
  assert.equal(await firstDay.locator('time').textContent(), '00:15');
  const earlier = history.getByRole('region', { name: /11 мая/ });
  assert.deepEqual(await earlier.locator('li p').allTextContents(), entries.slice(1).map(entry => entry.description));
  await earlier.getByText('Система', { exact: true }).waitFor();

  const filter = history.getByRole('button', { name: /Фильтры/i }).first();
  assert.equal(await filter.getAttribute('aria-expanded'), 'false');
  assert.ok(await history.getByLabel('Раздел', { exact: true }).isHidden());
  await filter.click();
  await history.getByLabel('Раздел', { exact: true }).click();
  const raidsRequested = waitForQuery(page, query => query.get('category') === 'raids');
  await page.getByRole('option', { name: 'Рейды', exact: true }).click();
  await raidsRequested;
  await history.getByText('По заданным фильтрам ничего не найдено.').waitFor();
  await history.getByLabel('Раздел', { exact: true }).click();
  await page.getByRole('option', { name: 'Хранилище' }).click();
  await history.getByText('Запущен розыгрыш').waitFor({ state: 'hidden' });
  assert.ok(await history.getByRole('button', { name: 'Фильтры 1' }).isVisible());
  await history.getByRole('searchbox', { name: 'Поиск по истории' }).fill('Клинок');
  await history.getByLabel('Инициатор').fill('Луна');
  await history.getByRole('button', { name: 'Выберите период' }).click();
  const grid = page.getByRole('grid');
  await grid.getByText('12', { exact: true }).click();
  const dated = waitForQuery(page, query => query.has('created_to'));
  await grid.getByText('14', { exact: true }).click();
  const range = new URL((await dated).url()).searchParams;
  assert.ok(range.get('created_from').endsWith('-12'));
  assert.ok(range.get('created_to').endsWith('-14'));
  await page.keyboard.press('Escape');
  await history.getByRole('button', { name: 'Фильтры 3' }).click();
  assert.ok(await history.getByLabel('Инициатор').isHidden());
  const next = waitForQuery(page, query => query.get('page') === '2');
  await history.getByRole('button', { name: 'Вперёд' }).click();
  const query = new URL((await next).url()).searchParams;
  assert.equal(query.get('category'), 'storage');
  assert.equal(query.get('actor_name'), 'Луна');
  assert.equal(query.get('search'), 'Клинок');
  assert.equal(query.get('created_to'), range.get('created_to'));
  await history.getByText('Ранее выдан Клинок ветра').waitFor();
  assert.ok(await history.getByRole('button', { name: 'К предыдущей дате' }).isDisabled());
  assert.ok(await history.getByRole('button', { name: 'К следующей дате' }).isDisabled());
  assert.ok(await history.getByRole('button', { name: 'Вперёд' }).isDisabled());
  await history.getByText('Страница 2', { exact: true }).waitFor();
  assert.ok(await history.getByRole('heading', { name: 'Лента действий' }).evaluate(
    heading => document.activeElement === heading,
  ));
  const previous = waitForQuery(page, params => params.get('page') === '1' && params.get('category') === 'storage');
  await history.getByRole('button', { name: 'Назад' }).click();
  const previousQuery = new URL((await previous).url()).searchParams;
  assert.equal(previousQuery.get('created_from'), range.get('created_from'));
  await history.getByText(entries[0].description).waitFor();
  assert.ok(await history.getByRole('button', { name: 'Назад' }).isDisabled());
  await history.getByRole('button', { name: 'Вперёд' }).click();
  await history.getByText('Ранее выдан Клинок ветра').waitFor();
  const reset = waitForQuery(page, params => params.size === 1 && params.get('page') === '1');
  await history.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await reset;
  await history.getByRole('button', { name: 'Фильтры', exact: true }).waitFor();
  assert.ok(await history.getByRole('button', { name: 'Сбросить фильтры' }).isHidden());
  await history.getByText('Запущен розыгрыш').waitFor();
  assert.ok(await history.getByRole('button', { name: 'Назад' }).isDisabled());
  assert.equal(guildRequests, 1);
  await identity.click();
  await page.waitForURL('**/guilds/8/info');
});

test('a member can retry loading the guild identity and see initials on mobile when the guild has no logo', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  await page.route(endpoint, route => respond(route, [entries[0]]));
  await page.route('**/api/v1/guilds/8', route => route.fulfill({
    json: { data: { ...guild, logo_card_url: null, logo_url: null } },
  }));
  await page.route('**/api/v1/guilds/8', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto(origin + path);
  await page.getByText(entries[0].description).waitFor();
  await page.getByRole('button', { name: 'Повторить загрузку гильдии' }).click();
  const identity = page.getByRole('link', { name: 'О гильдии «Северный ветер»' });
  await identity.getByText('СВ', { exact: true }).waitFor();
  await identity.getByText(guild.name, { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('mobile filtering ignores late responses and distinguishes an empty log, no matches and a failed request', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: {
      id: 9,
      name: 'Луна',
      email: 'luna@example.test',
      guild_ids: [8],
      theme_preference: 'light',
    },
  }));
  let sendOlder;
  const older = new Promise(resolve => { sendOlder = resolve; });
  let fail = false;
  await page.route(endpoint, async route => {
    const query = new URL(route.request().url()).searchParams;
    const search = query.get('search');
    if (search === 'старый') {
      await older;
      return respond(route, [entries[1]]);
    }
    if (fail) return route.fulfill({ status: 503, json: { message: 'История временно недоступна' } });
    return respond(route, search === 'клинок' ? [entries[0]] : []);
  });
  await page.goto(origin + path);
  await page.getByText('История гильдии пока пуста.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const query = page.getByRole('searchbox', { name: 'Поиск по истории' });
  const delayed = waitForQuery(page, params => params.get('search') === 'старый');
  await query.fill('старый');
  await delayed;
  await query.fill('клинок');
  await page.getByText(entries[0].description).waitFor();
  const processed = page.waitForResponse(response => new URL(response.url()).searchParams.get('search') === 'старый');
  sendOlder();
  await (await processed).finished();
  await page.waitForFunction(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await page.getByText(entries[0].description).isVisible());
  assert.equal(await page.getByText(entries[1].description).count(), 0);
  await query.fill('нет совпадений');
  await page.getByText('По заданным фильтрам ничего не найдено.').waitFor();
  fail = true;
  await query.fill('клинок');
  await page.getByRole('alert').getByText('История временно недоступна').waitFor();
  assert.equal(await page.getByText('По заданным фильтрам ничего не найдено.').count(), 0);
  fail = false;
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText(entries[0].description).waitFor();
});

test('private guild history is unavailable to a viewer denied access by the server', async t => {
  const page = await sitePage(t, { member: true });
  await page.route(endpoint, route => route.fulfill({ status: 403, json: { message: 'Нет доступа' } }));
  await page.goto(origin + path);
  await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Лента действий' }).count(), 0);
});

test('pagination returns to the last available page if records were removed between requests', async t => {
  const page = await sitePage(t, { member: true });
  const requested = [];
  await page.route(endpoint, route => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    requested.push(number);
    if (requested.length === 1) return respond(route, entries, 1, true);
    if (number === 2) return respond(route, [], 2);
    return respond(route, [entries[2]]);
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Вперёд' }).click();
  await page.getByText(entries[0].description).waitFor({ state: 'hidden' });
  await page.getByText(entries[2].description).waitFor();
  assert.deepEqual(requested, [1, 2, 1]);
  const nav = page.getByRole('navigation', { name: 'Страницы истории' });
  assert.ok(await nav.getByRole('button', { name: 'Назад' }).isDisabled());
  assert.ok(await nav.getByRole('button', { name: 'Вперёд' }).isDisabled());
});
