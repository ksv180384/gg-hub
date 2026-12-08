import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const api = /\/api\/v1\/user\/applications(?:\?|$)/;
const cases = [
  ['invitation', 'Северный ветер', 'Приглашение', 'Ждёт вашего ответа'],
  ['pending', 'Легионы Солизиума', 'Заявка', 'На рассмотрении'],
  ['approved', 'Рассвет', 'Приглашение', 'Принято'],
  ['approved', 'Небосвод', 'Заявка', 'Принята'],
  ['rejected', 'Серебряная стража', 'Приглашение', 'Отклонено'],
  ['rejected', 'Лунный свет', 'Заявка', 'Отклонена'],
  ['revoked', 'Стражи рубежа', 'Приглашение', 'Отозвано гильдией'],
  ['withdrawn', 'Алый рассвет', 'Заявка', 'Отозвана вами'],
];

function record(index) {
  const [status, name, kind] = cases[index % cases.length];
  return {
    id: index + 1,
    guild_id: index + 100,
    character_id: 41,
    guild: { id: index + 100, name },
    character: {
      id: 41,
      name: 'Астра',
      game: { id: 4, name: 'Throne and Liberty' },
    },
    invited_by_character_id: kind === 'Приглашение' && status !== 'revoked' ? 74 : null,
    kind: kind === 'Приглашение' ? 'invitation' : 'application',
    created_at: '2026-03-14T15:46:00Z',
    form_data: kind === 'Заявка' ? { 3: 'Рейды' } : {},
    status,
  };
}

function historyResponse(url, records) {
  const query = new URL(url).searchParams;
  const state = query.get('state');
  const page = Number(query.get('page'));
  const perPage = Number(query.get('per_page'));
  const filtered = records.filter(entry => {
    const active = ['pending', 'invitation'].includes(entry.status);
    return state === 'active' ? active : state === 'closed' ? !active : true;
  });
  return {
    data: filtered.slice((page - 1) * perPage, page * perPage),
    meta: {
      current_page: page,
      last_page: Math.max(1, Math.ceil(filtered.length / perPage)),
      per_page: perPage,
      total: filtered.length,
    },
  };
}

test('all statuses and invitation decisions are visible in both themes, with the journal header and sidebar', async t => {
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, timezone: 'Asia/Tokyo',
    } }));
    const records = cases.map((_, index) => record(index));
    records[1].character.game = { id: 7, name: 'Aion 2' };
    await page.route(api, route => route.fulfill({ json: historyResponse(route.request().url(), records) }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;

    await page.goto(origin + '/applications');
    const list = page.getByRole('list', { name: 'Заявки и приглашения' });
    await list.waitFor();
    assert.ok(await page.getByText(/3 месяца после отправки/).isVisible());
    assert.ok(await page.getByText(/ссылки на скриншоты, комментарии и голоса/).isVisible());
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      await menu.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    for (const [index, [, name, kind, status]] of cases.entries()) {
      const row = list.getByRole('link').nth(index);
      assert.ok(await row.getByRole('heading', { name, exact: true }).isVisible());
      assert.ok(await row.getByText(kind, { exact: true }).isVisible());
      assert.ok(await row.getByText(status, { exact: true }).isVisible());
      assert.equal(await row.getAttribute('href'), '/guilds/' + (100 + index) + '/applications/my/' + (index + 1));
    }
    assert.match(await list.getByRole('link').nth(1).innerText(), /Астра\s*· Aion 2/);
    assert.match(await list.locator('time').first().innerText(), /15\.03\.2026,? 00:46/);
    assert.equal(await page.getByRole('main').getByRole('link', { name: 'Каталог гильдий' }).getAttribute('href'), '/guilds');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await list.getByRole('link').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/guilds/100/applications/my/1');
  }
});

test('filters span the whole history, reset pagination and survive returning from details', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  const records = Array.from({ length: 63 }, (_, i) => record(i));
  records[60].guild.name = 'ОченьДлинноеНазваниеГильдииБезПробелов'.repeat(3);
  records[60].character = null;
  records[60].created_at = null;
  records[60].invited_by_character_id = null;
  records[60].kind = null;
  await page.route(api, route => route.fulfill({ json: historyResponse(route.request().url(), records) }));
  await page.goto(origin + '/applications?page=3');
  const main = page.getByRole('main');
  const list = main.getByRole('list', { name: 'Заявки и приглашения' });
  await main.getByRole('button', { name: 'Следующая страница' }).click();
  await main.getByText('Страница 4 из 4').waitFor();
  const lastPageRow = list.getByRole('link').first();
  assert.match(await lastPageRow.innerText(), /Персонаж #41/);
  assert.ok(await lastPageRow.getByText('Вступление в гильдию', { exact: true }).isVisible());
  assert.equal(await lastPageRow.locator('time').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await main.getByRole('button', { name: 'Следующая страница' }).isDisabled());
  const active = main.getByRole('button', { name: 'Активные', exact: true });
  await active.click();
  await page.waitForURL('**/applications?state=active');
  await list.waitFor();
  assert.equal(await active.getAttribute('aria-pressed'), 'true');
  assert.equal(await list.getByRole('link').count(), 16);
  assert.equal(await main.getByRole('navigation', { name: 'Страницы истории' }).count(), 0);
  assert.equal(await list.getByText('Отклонено', { exact: true }).count(), 0);
  await main.getByRole('button', { name: 'Завершённые' }).click();
  await main.getByText('Страница 1 из 3').waitFor();
  assert.ok(await main.getByRole('button', { name: 'Предыдущая страница' }).isDisabled());
  await main.getByRole('button', { name: 'Следующая страница' }).click();
  await main.getByText('Страница 2 из 3').waitFor();
  assert.match(await main.getByRole('status').innerText(), /47/);
  const href = await list.getByRole('link').first().getAttribute('href');
  await list.getByRole('link').first().click();
  await page.waitForURL(origin + href);
  await page.goBack();
  await main.getByText('Страница 2 из 3').waitFor();
  assert.equal(await list.getByRole('link').first().getAttribute('href'), href);
  await page.goto(origin + '/applications?state=closed&page=999');
  await page.waitForURL('**/applications?state=closed&page=3');
  await main.getByText('Страница 3 из 3').waitFor();
});

test('loading, an error, retry and empty history each have a distinct state', async t => {
  const page = await sitePage(t, { member: true });
  const pending = Promise.withResolvers();
  let requests = 0;
  await page.route(api, async route => {
    requests++;
    if (requests === 1) {
      await pending.promise;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: historyResponse(route.request().url(), []) });
  });
  await page.goto(origin + '/applications?state=closed', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  await main.getByText('Загрузка заявок и приглашений…').waitFor({ state: 'attached' });
  const empty = main.getByText('Завершённых заявок и приглашений пока нет');
  assert.equal(await empty.count(), 0);
  pending.resolve();
  await main.getByRole('alert').waitFor();
  assert.equal(await empty.count(), 0);
  await main.getByRole('button', { name: 'Повторить' }).click();
  await empty.waitFor();
  await main.getByRole('button', { name: 'Показать все записи' }).click();
  await main.getByText('У вас пока нет заявок и приглашений').waitFor();
  assert.equal(requests, 3);
});

test('a slow earlier filter cannot replace the current history', async t => {
  const page = await sitePage(t, { member: true });
  const pending = Promise.withResolvers();
  const records = cases.map((_, index) => record(index));
  await page.route(api, async route => {
    if (new URL(route.request().url()).searchParams.get('state') === 'active') await pending.promise;
    return route.fulfill({ json: historyResponse(route.request().url(), records) });
  });
  await page.goto(origin + '/applications');
  const main = page.getByRole('main');
  const activeRequest = page.waitForRequest(req => req.url().includes('state=active') && api.test(req.url()));
  await main.getByRole('button', { name: 'Активные' }).click();
  await activeRequest;
  await main.getByRole('button', { name: 'Завершённые' }).click();
  await main.getByText('Отклонено', { exact: true }).waitFor();
  const finished = page.waitForEvent('requestfinished', req => req.url().includes('state=active') && api.test(req.url()));
  pending.resolve();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await main.getByText('Отклонено', { exact: true }).isVisible());
  assert.equal(await main.getByText('Ждёт вашего ответа').count(), 0);
});

test('the history is private and expired sessions go to sign-in', async t => {
  const path = '/applications?state=closed&page=2';
  for (const member of [false, true]) {
    const page = await sitePage(t, { member });
    let requests = 0;
    await page.route(api, route => {
      requests++;
      return route.fulfill({ status: 401, json: {} });
    });
    await page.goto(origin + path);
    await page.waitForURL(url => url.pathname === '/login');
    if (!member) assert.equal(new URL(page.url()).searchParams.get('redirect'), path);
    assert.equal(requests, member ? 1 : 0);
  }
});
