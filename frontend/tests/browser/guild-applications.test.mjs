import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/applications';
const api = /\/api\/v1\/guilds\/8\/applications(?:\?|$)/;
const guild = { id: 8, name: 'Северный ветер' };
const recordsList = page => page.getByRole('list', { name: 'Заявки и приглашения гильдии' });

function record(id, status = 'pending', kind = 'application') {
  return {
    id,
    guild_id: guild.id,
    character_id: 100 + id,
    character: { id: 100 + id, name: 'Персонаж ' + id },
    status,
    kind,
    created_at: '2026-03-14T15:46:00Z',
    form_data: {},
  };
}

function response(url, records) {
  const query = new URL(url).searchParams;
  const page = Number(query.get('page'));
  const size = Number(query.get('per_page'));
  const name = query.get('character_name')?.toLowerCase();
  const status = query.get('status');
  const kind = query.get('kind');
  const filtered = records.filter(entry =>
    (!status || entry.status === status)
    && (!kind || entry.kind === kind)
    && (!name || entry.character?.name.toLowerCase().includes(name))
  );
  return {
    data: filtered.slice((page - 1) * size, page * size),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(filtered.length / size)), per_page: size, total: filtered.length },
  };
}

async function fixture(page, records, theme = 'dark') {
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Офицер', email: 'member@example.test', guild_ids: [8], theme_preference: theme, timezone: 'Asia/Tokyo',
  } }));
  await page.route('**/api/v1/guilds/8', route => route.fulfill({ json: { data: guild } }));
  await page.route(api, route => route.fulfill({ json: response(route.request().url(), records) }));
}

test('the guild inbox matches home navigation and shows status from the guild perspective', async t => {
  const records = [
    record(1), record(2, 'invitation', 'invitation'), record(3, 'approved'), record(4, 'rejected', 'invitation'),
    record(5, 'revoked', 'invitation'), record(6, 'withdrawn'), record(7, 'approved', null),
  ];
  records[1].invited_by_character = { id: 18, name: 'Астра' };
  records[5].character.name = 'ОченьДлинноеИмя'.repeat(6);
  records[6].character = null;
  const labels = ['На рассмотрении', 'Ожидает ответа', 'Принята', 'Отклонено', 'Отозвано гильдией', 'Отозвана игроком', 'Одобрено'];
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    await fixture(page, records, theme);
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const list = recordsList(page);
    await list.waitFor();
    const searchBox = await page.getByRole('searchbox', { name: 'Имя персонажа' }).boundingBox();
    const statusBox = await page.getByLabel('Статус', { exact: true }).boundingBox();
    if (width >= 640) assert.ok(Math.abs(searchBox.y - statusBox.y) < 2);
    else assert.ok(statusBox.y >= searchBox.y + searchBox.height);
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      await menu.locator('a[href="' + path + '"]').waitFor();
      await menu.getByLabel('Закрыть').click();
    }
    for (const [i, entry] of records.entries()) {
      const link = list.getByRole('link').nth(i);
      assert.ok(await link.getByRole('heading', { name: entry.character?.name ?? 'Персонаж #107', exact: true }).isVisible());
      assert.ok(await link.getByText(labels[i], { exact: true }).isVisible());
      assert.equal(await link.getAttribute('href'), path + '/list/' + entry.id);
    }
    assert.match(await list.getByRole('link').nth(1).innerText(), /От кого · Астра/);
    assert.match(await list.locator('time').first().innerText(), /15\.03\.2026,? 00:46/);
    assert.equal(await page.getByLabel('О гильдии «Северный ветер»').getAttribute('href'), '/guilds/8/info');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('filters apply across guild pages and survive opening a record and going back', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const records = Array.from({ length: 43 }, (_, i) => record(i + 1, i % 2 ? 'approved' : 'pending'));
  await fixture(page, records);
  await page.route('**/api/v1/guilds/8/applications/41', route => route.fulfill({ json: { data: records[40] } }));
  await page.goto(origin + path + '?status=pending&page=8');
  const list = recordsList(page);
  await list.getByRole('heading', { name: 'Персонаж 41', exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('page'), '2');
  await list.getByRole('link').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/guilds/8/applications/list/41');
  await page.goBack();
  await list.getByRole('heading', { name: 'Персонаж 41', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Предыдущая страница' }).click();
  await list.getByRole('heading', { name: 'Персонаж 1', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await list.getByRole('heading', { name: 'Персонаж 41', exact: true }).waitFor();
  const search = page.getByRole('searchbox', { name: 'Имя персонажа' });
  await search.fill('Персонаж 2');
  await page.getByLabel('Статус', { exact: true }).click();
  await page.getByRole('option', { name: 'Принятые', exact: true }).click();
  await list.getByRole('heading', { name: 'Персонаж 2', exact: true }).waitFor();
  assert.equal(await list.getByRole('link').count(), 6);
  assert.equal(new URL(page.url()).searchParams.get('page'), null);
  assert.equal(new URL(page.url()).searchParams.get('character_name'), 'Персонаж 2');
  await search.fill('никого');
  await page.getByText('По этим фильтрам ничего не найдено').waitFor();
  await page.getByRole('button', { name: 'Показать все записи' }).click();
  await list.getByRole('heading', { name: 'Персонаж 1', exact: true }).waitFor();
  assert.equal(await search.inputValue(), '');
  assert.equal(new URL(page.url()).search, '');
});

test('a late response cannot replace results for the selected status', async t => {
  const page = await sitePage(t, { member: true });
  const records = [record(1), record(2, 'revoked', 'invitation')];
  await fixture(page, records);
  const pending = Promise.withResolvers();
  await page.route(api, async route => {
    const url = route.request().url();
    if (new URL(url).searchParams.get('status') === 'pending') await pending.promise;
    return route.fulfill({ json: response(url, records) });
  });
  await page.goto(origin + path);
  const list = recordsList(page);
  await list.waitFor();
  const status = page.getByLabel('Статус', { exact: true });
  const pendingRequest = request => api.test(request.url()) && request.url().includes('status=pending');
  const started = page.waitForRequest(pendingRequest);
  await status.click();
  await page.getByRole('option', { name: 'На рассмотрении' }).click();
  await started;
  await status.click();
  await page.getByRole('option', { name: 'Приглашение отозвано' }).click();
  await list.getByText('Отозвано гильдией').waitFor();
  const finished = page.waitForEvent('requestfinished', pendingRequest);
  pending.resolve();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Персонаж 2']);
});

test('guild inbox distinguishes access, empty results and retryable failures', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  const page = await sitePage(t, { member: true });
  await fixture(page, []);
  for (const status of [403, 404, 503]) {
    await page.route(api, route => route.fulfill({ status, json: {} }), { times: 1 });
    await page.goto(origin + path);
    if (status === 403) await page.getByText('У вас недостаточно прав для просмотра заявок в гильдию.').waitFor();
    if (status === 404) await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
    if (status === 503) await page.getByRole('button', { name: 'Повторить' }).click();
    assert.equal(await recordsList(page).count(), 0);
  }
  await page.getByText('Заявок и приглашений пока нет').waitFor();
});

test('record type combines with status and name and survives a round trip to the detail', async t => {
  const page = await sitePage(t, { member: true });
  const records = [
    ...Array.from({ length: 22 }, (_, i) => record(i + 1, 'approved', 'invitation')),
    record(23, 'approved', 'application'),
    record(24, 'approved', null),
    record(25, 'invitation', 'invitation'),
  ];
  await fixture(page, records);
  await page.route('**/api/v1/guilds/8/applications/21', route => route.fulfill({ json: records[20] }));
  await page.goto(origin + path + '?status=approved&character_name=Персонаж&page=2');
  const list = recordsList(page);
  const kind = page.getByRole('group', { name: 'Тип записи' });
  await list.getByText('Персонаж 24', { exact: true }).waitFor();
  await kind.getByRole('button', { name: 'Приглашения' }).click();
  await list.getByText('Персонаж 1', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('page'), null);
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  const row = list.getByRole('link').first();
  await row.getByText('Персонаж 21', { exact: true }).waitFor();
  assert.equal(await list.getByRole('link').count(), 2);
  const filteredPath = new URL(page.url()).pathname + new URL(page.url()).search;
  await row.click();
  const back = page.getByRole('main').getByRole('link', { name: 'Заявки и приглашения', exact: true });
  assert.equal(await back.getAttribute('href'), filteredPath);
  await back.click();
  await row.getByText('Персонаж 21', { exact: true }).waitFor();
  await page.reload();
  await list.getByText('Персонаж 22', { exact: true }).waitFor();
  assert.equal(await kind.getByRole('button', { name: 'Приглашения' }).getAttribute('aria-pressed'), 'true');
  await kind.getByRole('button', { name: 'Заявки' }).click();
  await list.getByText('Персонаж 23', { exact: true }).waitFor();
  assert.equal(await list.getByRole('link').count(), 1);
  assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), {
    status: 'approved', character_name: 'Персонаж', kind: 'application',
  });
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await list.getByText('Персонаж 1', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).search, '');
});
