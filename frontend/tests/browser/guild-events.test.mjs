import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/events';
const history = '**/api/v1/guilds/8/event-history';
const settings = '**/api/v1/guilds/8/settings';
const types = '**/api/v1/event-history-titles';
const create = 'dobavliat-sobytie';
const edit = 'redaktirovat-sobytie';
const remove = 'udaliat-sobytie';

function entry(id, title, occurred_at, description = '') {
  return {
    id, guild_id: 8, title, occurred_at, description,
    participants: [{ id: 1, external_name: 'Луна' }, { id: 2, character_id: 12 }],
    screenshots: [],
  };
}
const siege = {
  ...entry(3, 'Осада замка', '2026-03-31T19:45:00Z', 'Сбор у северных ворот'),
  screenshots: [{ id: 4, url: '/assets/images/1.webp', title: 'После осады', sort_order: 0 }],
};
const raid = entry(9, 'Совместный рейд', '2026-03-31T19:45:00Z', 'Сбор у тронного зала');
const hunt = entry(1, 'Охота на босса', '2026-03-11T09:30:00Z');
const unknown = entry(2, 'Старая запись', null);

async function setup(t, { width = 1280, theme = 'dark', permissions = [], dkp = true, records } = {}) {
  const page = await sitePage(t, { member: true, width });
  const state = { records: records ?? [unknown, siege, hunt, raid] };
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Участник', email: 'member@example.test', guild_ids: [8],
    timezone: 'Asia/Tokyo', theme_preference: theme,
  } }));
  await page.route(settings, route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', dkp_enabled: dkp, my_permission_slugs: permissions,
  } } }));
  await page.route(history, route => route.fulfill({ json: { data: state.records } }));
  return { page, state };
}

test('history uses the home navigation in both themes, groups by the local month and fits a phone', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const { page } = await setup(t, { width, theme, permissions: [create, edit, remove] });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width >= 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const main = page.getByRole('main');
    const april = main.getByRole('region', { name: /апрель 2026/i });
    await april.getByRole('link', { name: 'Осада замка', exact: true }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.equal(await sidebar.getByRole('link', { name: 'События', exact: true }).getAttribute('aria-current'), 'page');
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await menu.getByRole('link', { name: 'События', exact: true }).getAttribute('href'), path);
      await menu.getByLabel('Закрыть').click();
    }
    assert.deepEqual(await main.getByRole('heading', { level: 3 }).allTextContents(),
      [raid.title, siege.title, hunt.title, unknown.title]);
    assert.equal(await main.getByRole('link', { name: 'Добавить событие' }).getAttribute('href'), path + '/create');
    assert.equal(await main.getByRole('link', { name: 'О гильдии «Северный ветер»' }).getAttribute('href'), '/guilds/8/info');
    const row = april.getByRole('listitem').last();
    assert.equal(await row.getByText('04:45', { exact: true }).count(), 1);
    assert.ok(await row.getByText('2 участника', { exact: true }).isVisible());
    assert.equal(await row.locator('img').getAttribute('src'), '/assets/images/1.webp');
    assert.equal(await row.locator('img').isVisible(), width >= 640);
    assert.ok(await main.getByRole('region', { name: 'Без даты' }).getByText(unknown.title).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('search, sorting and the return from a record work together for a reader', async t => {
  const { page } = await setup(t, { width: 390 });
  await page.route(history + '/3', route => route.fulfill({ json: siege }));
  await page.goto(origin + path);
  const main = page.getByRole('main');
  const search = main.getByRole('searchbox', { name: 'Поиск по событиям' });
  await main.getByRole('link', { name: raid.title }).waitFor();
  assert.equal(await main.getByRole('link', { name: 'Добавить событие' }).count(), 0);
  assert.equal(await main.getByRole('button', { name: /Действия с событием/ }).count(), 0);
  await search.fill('  СБОР  ');
  await main.getByRole('link', { name: hunt.title }).waitFor({ state: 'hidden' });
  await main.getByRole('combobox', { name: 'Сортировка' }).click();
  await page.getByRole('option', { name: 'Сначала старые' }).click();
  await page.waitForURL(url => url.searchParams.get('order') === 'asc');
  assert.deepEqual(await main.getByRole('heading', { level: 3 }).allTextContents(), [siege.title, raid.title]);
  const link = main.getByRole('link', { name: siege.title });
  await link.focus();
  await page.keyboard.press('Enter');
  await main.getByRole('heading', { level: 1, name: siege.title }).waitFor();
  await main.getByRole('button', { name: 'К списку событий' }).click();
  await link.waitFor();
  assert.equal((await search.inputValue()).trim(), 'СБОР');
  assert.deepEqual(await main.getByRole('heading', { level: 3 }).allTextContents(), [siege.title, raid.title]);
  await search.fill('охота');
  await main.getByRole('link', { name: hunt.title }).waitFor();
  await search.fill('ничего похожего');
  await main.getByText('По этому запросу событий не найдено.').waitFor();
  await main.getByRole('button', { name: 'Очистить поиск' }).click();
  await main.getByRole('link', { name: unknown.title }).waitFor();
  assert.deepEqual(await main.getByRole('heading', { level: 3 }).allTextContents(),
    [unknown.title, hunt.title, siege.title, raid.title]);
});

test('edit and delete actions respect individual permissions and deletion supports cancel and retry', async t => {
  const editor = await setup(t, { permissions: [edit] });
  await editor.page.goto(origin + path);
  await editor.page.getByRole('button', { name: 'Действия с событием «Осада замка»' }).click();
  const menu = editor.page.getByRole('menu');
  assert.equal(await menu.getByRole('menuitem', { name: 'Редактировать' }).getAttribute('href'), path + '/3/edit');
  assert.equal(await menu.getByRole('menuitem', { name: 'Удалить' }).count(), 0);
  const { page, state } = await setup(t, { permissions: [remove] });
  let deletes = 0;
  await page.route(history + '/3', route => {
    assert.equal(route.request().method(), 'DELETE');
    deletes++;
    if (deletes === 1) return route.fulfill({ status: 422, json: { message: 'Повторите попытку.' } });
    state.records = state.records.filter(item => item.id !== 3);
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + path);
  const trigger = page.getByRole('button', { name: 'Действия с событием «Осада замка»' });
  await trigger.click();
  assert.equal(await page.getByRole('menuitem', { name: 'Редактировать' }).count(), 0);
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  const dialog = page.getByRole('dialog', { name: 'Удалить событие?' });
  assert.match(await dialog.innerText(), /Осада замка/);
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(deletes, 0);
  await trigger.click();
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await dialog.getByRole('alert').getByText('Повторите попытку.').waitFor();
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await trigger.count(), 0);
  assert.ok(await page.getByRole('link', { name: raid.title }).isVisible());
});

test('type directory supports creation, DKP editing and confirmation for an unused type', async t => {
  const { page } = await setup(t, { width: 390 });
  const used = { id: 1, name: 'Осада', histories_count: 3, dkp_base_points: 10 };
  await page.route(types + '?limit=0', route => route.fulfill({ json: { data: [used] } }));
  const calls = [];
  await page.route(types, route => {
    const data = route.request().postDataJSON();
    calls.push(data);
    return route.fulfill({ json: { data: { ...data, id: 2, histories_count: 0 } } });
  });
  let deletes = 0;
  await page.route(types + '/2', route => {
    if (route.request().method() === 'PUT') {
      const data = route.request().postDataJSON();
      calls.push(data);
      return route.fulfill({ json: { data: { ...data, id: 2, histories_count: 0 } } });
    }
    deletes++;
    return deletes === 1
      ? route.fulfill({ status: 422, json: { message: 'Не удалось удалить вид.' } })
      : route.fulfill({ status: 204 });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Виды событий' }).click();
  const dialog = page.getByRole('dialog', { name: 'Виды событий' });
  assert.ok(await dialog.getByRole('button', { name: 'Удалить вид «Осада»' }).isDisabled());
  await dialog.getByRole('button', { name: 'Добавить вид' }).click();
  const save = dialog.getByRole('button', { name: 'Добавить', exact: true });
  await save.click();
  assert.equal(calls.length, 0);
  await dialog.getByLabel('Название вида').fill(' Рейд ');
  await dialog.getByLabel('Очки ДКП', { exact: true }).fill('12');
  await save.click();
  await dialog.getByRole('button', { name: 'Изменить вид «Рейд»' }).click();
  await dialog.getByRole('checkbox').check();
  assert.ok(await dialog.getByLabel('Очки ДКП', { exact: true }).isDisabled());
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await dialog.getByText('ДКП распределяются по участникам').waitFor();
  assert.deepEqual(calls, [
    { name: 'Рейд', dkp_base_points: 12, distribute_dkp_to_participants: false },
    { name: 'Рейд', dkp_base_points: null, distribute_dkp_to_participants: true },
  ]);
  const del = dialog.getByRole('button', { name: 'Удалить вид «Рейд»' });
  await del.click();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(deletes, 0);
  await del.click();
  const confirm = dialog.getByRole('button', { name: 'Удалить', exact: true });
  await confirm.click();
  await dialog.getByRole('alert').waitFor();
  await confirm.click();
  await dialog.getByRole('button', { name: 'Добавить вид' }).waitFor();
  assert.equal(await del.count(), 0);
});

test('empty history, access denials and temporary failures have separate views', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  const { page } = await setup(t, { records: [], dkp: false });
  for (const status of [403, 404, 503]) {
    await page.route(history, route => route.fulfill({ status, json: {} }), { times: 1 });
    await page.goto(origin + path);
    if (status === 503) {
      await page.getByText('Не удалось загрузить историю событий.').waitFor();
      await page.getByRole('main').getByRole('button', { name: 'Повторить' }).click();
      await page.getByText('Пока нет записей в истории событий.').waitFor();
    } else {
      await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
    }
  }
  await page.route(types + '?limit=0', route => route.fulfill({ json: { data: [] } }));
  await page.route(types + '?limit=0', route =>
    route.fulfill({ status: 503, json: { message: 'Справочник временно недоступен.' } }), { times: 1 });
  await page.getByRole('button', { name: 'Виды событий' }).click();
  const dialog = page.getByRole('dialog', { name: 'Виды событий' });
  await dialog.getByRole('alert').getByText('Справочник временно недоступен.').waitFor();
  await dialog.getByRole('button', { name: 'Повторить' }).click();
  await dialog.getByText('Пока нет видов событий.').waitFor();
  await dialog.getByRole('button', { name: 'Добавить вид' }).click();
  assert.equal(await dialog.getByLabel('Очки ДКП', { exact: true }).count(), 0);
});

test('retrying permissions keeps history readable and a late directory response cannot replace a fresh one', async t => {
  const { page } = await setup(t, { permissions: [edit] });
  await page.route(settings, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  await main.getByRole('alert').getByText('Не удалось загрузить права и настройки гильдии.').waitFor();
  await main.getByRole('link', { name: siege.title }).waitFor();
  assert.equal(await main.getByRole('button', { name: /Действия с событием/ }).count(), 0);
  await main.getByRole('button', { name: 'Повторить' }).click();
  await main.getByRole('button', { name: 'Действия с событием «Осада замка»' }).waitFor();

  const hold = Promise.withResolvers();
  const started = Promise.withResolvers();
  let reads = 0;
  await page.route(types + '?limit=0', async route => {
    const current = ++reads;
    if (current === 1) {
      started.resolve();
      await hold.promise;
    }
    return route.fulfill({ json: { data: [{ id: 1, name: current === 1 ? 'Старое название' : 'Новое название' }] } });
  });
  const open = main.getByRole('button', { name: 'Виды событий' });
  const dialog = page.getByRole('dialog', { name: 'Виды событий' });
  await open.click();
  await started.promise;
  await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
  await open.click();
  await dialog.getByText('Новое название', { exact: true }).waitFor();
  const wait = page.waitForEvent('requestfinished', request => request.url().includes('event-history-titles?limit=0'));
  hold.resolve();
  await wait;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await dialog.getByText('Новое название', { exact: true }).isVisible());
  assert.equal(await dialog.getByText('Старое название', { exact: true }).count(), 0);
});
