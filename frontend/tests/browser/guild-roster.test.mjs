import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { origin, sitePage } from './game-site.mjs';

const guild = { id: 8, name: 'Северный ветер', game_id: 4 };
const path = '/guilds/8/roster';
const api = '**/api/v1';
const classes = ['Маг', 'Целитель', 'Лучник'].map((name, i) => ({ id: i + 1, name, slug: 'class-' + i }));
const roles = ['Офицер', 'Участник', 'Резерв'].map((name, i) => ({ id: i + 1, name, slug: 'role-' + i }));
const common = { id: 1, name: 'PvE', slug: 'pve' };
const raid = { id: 2, name: 'Рейд', slug: 'raid', used_by_guild_id: 8 };
const personal = { id: 3, name: 'Вечером', slug: 'evening', used_by_user_id: 9 };
const members = [
  { character_id: 51, member_id: 91, name: 'Golas', guild_role: roles[0], game_classes: classes.slice(0, 2),
    tags: [raid], personal_tags: [common, raid, personal], is_shadow: false },
  { character_id: 52, member_id: 92, name: 'Горлица', guild_role: roles[0], game_classes: [classes[0]],
    tags: [raid], personal_tags: [common], is_shadow: true },
  { character_id: 53, member_id: 93, name: 'Лин', guild_role: roles[1], game_classes: [classes[2]],
    tags: [], personal_tags: [], is_shadow: false },
];

async function fixture(page, { manage = false, data = members } = {}) {
  const payloads = {
    '/guilds/8': { data: guild },
    [path]: { data, meta: { guild_roles: roles, my_permission_slugs: manage ? ['manage-shadow-members'] : [] } },
    '/games/4': { data: { id: 4, max_classes_per_character: 2 } },
    '/games/4/game-classes': { data: classes },
  };
  for (const [endpoint, json] of Object.entries(payloads)) {
    await page.route(api + endpoint, route => route.fulfill({ json }));
  }
}

async function memberFixture(page, member, { permissions = {}, slugs = [], dkp = false, grants = [] } = {}) {
  const id = member.character_id;
  const responses = {
    [path + '/' + id]: { data: member, ...permissions },
    '/guilds/8/roles': { data: [...roles, { id: 10, name: 'Лидер', slug: 'leader' }] },
    '/tags?guild_id=8': { data: [raid] },
    '/guilds/8/bank/context': { data: { dkp_enabled: dkp, my_permission_slugs: slugs } },
    ['/guilds/8/members/' + id + '/dkp']: { data: { balance: 28 } },
    ['/guilds/8/bank/members/' + id + '/grants']: { data: grants },
  };
  for (const [endpoint, json] of Object.entries(responses)) {
    await page.route(api + endpoint, route => route.fulfill({ json }));
  }
}

test('the roster matches the home shell, shows real member data and links to the roster profile', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await page.route(api + '/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, guild_ids: [8],
    } }));
    const longTag = 'Авангард'.repeat(8);
    const data = [...members, {
      ...members[2],
      character_id: 55,
      name: 'ДлинноеИмяБезПробелов'.repeat(4),
      guild_role: { ...roles[1], name: 'ДлиннаяРольБезПробелов'.repeat(3) },
      personal_tags: Array.from({ length: 13 }, (_, i) => ({
        id: 50 + i,
        name: i === 0 ? longTag : 'Тег' + i,
        slug: 't' + i,
      })),
    }];
    await fixture(page, { data });
    await memberFixture(page, data[0], { dkp: true });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const list = page.getByRole('list', { name: 'Участники гильдии' });
    await list.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await menu.getByRole('link', { name: 'Состав', exact: true }).getAttribute('href'), path);
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    assert.equal(await page.getByRole('link', { name: 'О гильдии «Северный ветер»' }).getAttribute('href'), '/guilds/8/info');
    const row = list.getByRole('link', { name: 'Golas' });
    for (const label of ['Офицер', 'Маг', 'Целитель', 'PvE', 'Вечером']) {
      assert.ok(await row.getByText(label, { exact: true }).isVisible());
    }
    const tags = row.getByRole('list', { name: 'Теги персонажа' });
    assert.deepEqual(await tags.getByRole('listitem').allTextContents(), [
      'Общий тег — PvE', 'Тег гильдии — Рейд', 'Личный тег — Вечером',
    ]);
    assert.equal(await list.getByRole('link', { name: 'Лин', exact: true }).getByRole('list').count(), 0);
    const manyTags = list.getByRole('link', { name: data[3].name }).getByRole('list', { name: 'Теги персонажа' });
    assert.equal(await manyTags.getByRole('listitem').count(), 11);
    const longLabel = manyTags.getByText(longTag, { exact: true });
    assert.ok(await longLabel.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (width === 320) {
      assert.ok(await longLabel.evaluate(el => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight)));
    }
    assert.ok(await list.getByRole('link', { name: 'Горлица' }).getByText('Без аккаунта').isVisible());
    assert.ok(await list.getByText('+3', { exact: true }).isVisible());
    assert.equal(await page.getByRole('button', { name: 'Импорт из Excel' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const tagAppearance = list => list.getByRole('listitem').evaluateAll(items => items.map(item => {
      const badge = item.firstElementChild;
      const style = getComputedStyle(badge);
      return [item.textContent, badge.querySelector('svg').getAttribute('class'), style.backgroundColor, style.color, style.borderRadius];
    }));
    const rosterTags = await tagAppearance(tags);
    await row.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/guilds/8/roster/51');
    const profile = page.getByRole('region', { name: 'Участник гильдии', exact: true });
    await profile.getByRole('heading', { name: 'Golas', level: 1 }).waitFor();
    assert.deepEqual(await tagAppearance(profile.getByLabel('Теги персонажа')), rosterTags);
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await menu.getByRole('link', { name: 'Состав', exact: true }).getAttribute('href'), path);
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    await profile.getByText('28', { exact: true }).waitFor();
    assert.ok(await profile.getByText('Офицер', { exact: true }).isVisible());
    assert.ok(await profile.getByLabel('Классы персонажа').getByText('Целитель').isVisible());
    assert.equal(await profile.getByRole('button').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await profile.getByRole('link', { name: 'К составу гильдии' }).click();
    await list.waitFor();
    await memberFixture(page, data[3]);
    await list.getByRole('link', { name: data[3].name }).click();
    await profile.getByRole('heading', { name: data[3].name, level: 1 }).waitFor();
    assert.ok(await profile.getByText('+3').isVisible());
    assert.equal(await profile.getByRole('heading', { name: 'Очки ДКП' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('member officers can manage guild tags, roles and DKP from the profile', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const character = { ...members[0], personal_tags: [common, personal], dkp_coefficient: 1.5 };
  await fixture(page);
  await memberFixture(page, character, {
    permissions: { can_edit_guild_tags: true, can_change_role: true, can_exclude: true, can_manage_dkp_coefficient: true },
    slugs: ['peredavat-predmety-polzovateliam'],
    dkp: true,
    grants: [{
      id: 65, item: { name: 'Посох', dkp_cost: 8 }, dkp_charged: 0,
      quantity: 2, granted_by_character: { name: 'Лин' }, granted_at: '2026-11-02T16:30:00Z', reason: 'За участие в рейде',
    }],
  });
  const tagUpdates = [];
  await page.route(api + '/guilds/8/members/51/tags', route => {
    tagUpdates.push(route.request().postDataJSON().tag_ids);
    return tagUpdates.length === 1
      ? route.fulfill({ status: 422, json: { message: 'Не удалось снять тег' } })
      : route.fulfill({ json: {} });
  });
  await page.goto(origin + path + '/51');
  const profile = page.getByRole('region', { name: 'Участник гильдии', exact: true });
  const tags = profile.getByLabel('Теги персонажа');
  await tags.waitFor();
  assert.equal(await tags.getByRole('button').count(), 0);
  await profile.getByRole('button', { name: 'Изменить теги' }).click();
  const remove = tags.getByRole('button', { name: 'Снять тег «Рейд»' });
  assert.equal(await tags.getByRole('button').count(), 1);
  await remove.click();
  await profile.getByText('Не удалось снять тег', { exact: true }).waitFor();
  await remove.click();
  await tags.getByText('Рейд', { exact: true }).waitFor({ state: 'hidden' });
  await profile.getByRole('button', { name: 'Открыть список тегов' }).click();
  await page.getByRole('option', { name: 'Рейд' }).click();
  await remove.waitFor();
  await profile.getByRole('button', { name: 'Готово' }).click();
  assert.deepEqual(tagUpdates, [[], [], [raid.id]]);
  assert.equal(await tags.getByRole('button').count(), 0);
  const role = profile.getByLabel('Роль в гильдии', { exact: true });
  await role.click();
  assert.equal(await page.getByRole('option', { name: 'Лидер' }).count(), 0);
  const roleUpdate = page.waitForRequest(api + '/guilds/8/members/51/role');
  await page.getByRole('option', { name: 'Резерв' }).click();
  assert.deepEqual((await roleUpdate).postDataJSON(), { guild_role_id: roles[2].id });
  await role.getByText('Резерв').waitFor();

  const grant = profile.getByRole('list', { name: 'Выданные предметы' });
  for (const value of ['Посох', '0 ДКП', '×2', 'Выдал Лин', 'За участие в рейде']) {
    assert.ok(await grant.getByText(value, { exact: true }).isVisible());
  }
  assert.equal(await profile.getByRole('link', { name: 'Открыть хранилище' }).getAttribute('href'), '/guilds/8/bank');
  await profile.getByRole('button', { name: 'Изменить баланс' }).click();
  const balance = page.getByRole('dialog', { name: 'Очки ДКП' });
  await balance.getByRole('button', { name: 'Начислить' }).click();
  await balance.getByText('Укажите целое положительное количество очков ДКП.').waitFor();
  await balance.getByLabel('Количество очков').fill('5');
  await page.route(api + '/guilds/8/members/51/dkp', route => route.fulfill({
    status: 503, json: { message: 'Баланс временно недоступен' },
  }), { times: 1 });
  const amountRequest = page.waitForRequest(api + '/guilds/8/members/51/dkp/adjust');
  await balance.getByRole('button', { name: 'Списать' }).click();
  assert.deepEqual((await amountRequest).postDataJSON(), { amount: -5, reason: null });
  await balance.waitFor({ state: 'hidden' });
  await profile.getByText('Баланс временно недоступен').waitFor();
  assert.ok(await profile.getByRole('button', { name: 'Изменить баланс' }).isDisabled());
  await page.route(api + '/guilds/8/members/51/dkp', route => route.fulfill({ json: { data: { balance: 23 } } }));
  await profile.getByRole('button', { name: 'Повторить' }).click();
  await profile.getByText('23', { exact: true }).waitFor();
  await profile.getByRole('button', { name: 'Изменить коэффициент' }).click();
  const coeff = page.getByRole('dialog', { name: 'Коэффициент ДКП' });
  await coeff.getByLabel('Коэффициент *', { exact: true }).fill('');
  await coeff.getByRole('button', { name: 'Сохранить' }).click();
  await coeff.getByText(/Укажите коэффициент/).waitFor();
  const coefficientPath = api + '/guilds/8/members/51/dkp-coefficient';
  await page.route(coefficientPath, route => route.fulfill({ json: { data: { ...character, dkp_coefficient: 0 } } }));
  const coefficientUpdate = page.waitForRequest(coefficientPath);
  await coeff.getByLabel('Коэффициент *', { exact: true }).fill('0');
  await coeff.getByRole('button', { name: 'Сохранить' }).click();
  assert.deepEqual((await coefficientUpdate).postDataJSON(), { dkp_coefficient: 0 });
  await coeff.waitFor({ state: 'hidden' });
  assert.ok(await profile.getByText('0', { exact: true }).isVisible());

  await profile.getByRole('button', { name: 'Исключить из гильдии' }).click();
  const confirm = page.getByRole('dialog', { name: 'Исключить из гильдии' });
  assert.ok(await confirm.getByText(character.name, { exact: true }).isVisible());
  await confirm.getByRole('button', { name: 'Отмена' }).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(new URL(page.url()).pathname, path + '/51');
});

test('member access, retries, empty tags and shadow actions respect the profile permissions', async t => {
  const detail = path + '/52';
  const guest = await sitePage(t);
  let privateReads = 0;
  guest.on('request', request => { if (request.url().endsWith('/api/v1' + detail)) privateReads++; });
  await guest.goto(origin + detail);
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(new URL(guest.url()).searchParams.get('redirect'), detail);
  assert.equal(privateReads, 0);

  const page = await sitePage(t, { member: true });
  const shadow = { ...members[1], tags: [], personal_tags: [] };
  await fixture(page);
  await memberFixture(page, shadow, {
    permissions: { can_exclude: true },
    slugs: ['manage-shadow-members', 'link-shadow-members'],
  });
  await page.route(api + detail, route => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await page.goto(origin + detail);
  await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  assert.equal(new URL(page.url()).pathname, detail);
  await page.route(api + detail, route => route.fulfill({ status: 404, json: { message: 'Участник не найден' } }), { times: 1 });
  await page.reload();
  await page.getByText('Участник не найден в составе гильдии.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  const profile = page.getByRole('region', { name: 'Участник гильдии', exact: true });
  await profile.getByRole('heading', { name: shadow.name }).waitFor();
  assert.ok(await profile.getByText('Без аккаунта').isVisible());
  assert.ok(await profile.getByText('Нет тегов').isVisible());
  await profile.getByText('Пока нет полученных предметов.').waitFor();
  await profile.getByRole('button', { name: 'Редактировать персонажа' }).waitFor();
  assert.ok(await profile.getByRole('button', { name: 'Получить ссылку для привязки' }).isVisible());
  assert.equal(await profile.getByRole('button', { name: 'Исключить из гильдии' }).count(), 0);
  await profile.getByRole('button', { name: 'Архивировать' }).click();
  const archive = page.getByRole('dialog', { name: 'Архивировать участника?' });
  await archive.getByRole('button', { name: 'Отмена' }).click();
  await archive.waitFor({ state: 'hidden' });
});

test('filters combine, respect the class limit, export the visible rows and reset on mobile', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  await fixture(page, { manage: true });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  const list = main.getByRole('list', { name: 'Участники гильдии' });
  const count = main.getByRole('status');
  await list.waitFor();
  const filterButton = main.getByRole('button', { name: /Фильтры/ });
  await filterButton.click();
  await main.getByLabel('Роль в гильдии', { exact: true }).click();
  await page.getByRole('option', { name: 'Резерв' }).click();
  await main.getByText('По заданным фильтрам никого не найдено.').waitFor();
  assert.ok(await main.getByRole('button', { name: 'Выгрузить в Excel' }).isDisabled());
  await main.getByLabel('Роль в гильдии', { exact: true }).click();
  await page.getByRole('option', { name: 'Офицер' }).click();
  assert.equal(await count.innerText(), '2 из 3');
  await main.getByLabel('Аккаунт', { exact: true }).click();
  await page.getByRole('option', { name: 'Без аккаунта' }).click();
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Горлица']);
  await main.getByLabel('Аккаунт', { exact: true }).click();
  await page.getByRole('option', { name: 'Все участники' }).click();
  await main.getByLabel('Классы', { exact: true }).click();
  const menu = page.getByRole('menu');
  await menu.getByText('Маг', { exact: true }).click();
  await menu.getByText('Целитель', { exact: true }).click();
  assert.ok(await menu.getByRole('checkbox', { name: 'Лучник' }).isDisabled());
  await page.keyboard.press('Escape');
  await main.getByLabel('Теги', { exact: true }).click();
  assert.equal(await menu.getByText('Вечером', { exact: true }).count(), 0);
  await menu.getByText('PvE', { exact: true }).click();
  await menu.getByText('Рейд', { exact: true }).click();
  await page.keyboard.press('Escape');
  await main.getByRole('searchbox', { name: 'Поиск по нику' }).fill('  gOL  ');
  await filterButton.click();
  assert.equal(await filterButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await count.innerText(), '1 из 3');
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Golas']);
  const downloaded = page.waitForEvent('download');
  await main.getByRole('button', { name: 'Выгрузить в Excel' }).click();
  const download = await downloaded;
  assert.match(download.suggestedFilename(), /^Северный ветер_roster_.*\.xlsx$/);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.concat(chunks));
  const sheet = workbook.getWorksheet('Состав');
  assert.equal(sheet.rowCount, 2);
  assert.deepEqual(sheet.getRow(2).values.slice(1), ['Golas', 'Офицер', 'Маг, Целитель', 'PvE', 'Рейд', 91]);
  await main.getByRole('button', { name: 'Сбросить фильтры' }).click();
  assert.equal(await main.getByRole('searchbox').inputValue(), '');
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Golas', 'Горлица', 'Лин']);
  await main.getByRole('button', { name: 'Добавить персонажа' }).click();
  await page.getByRole('dialog', { name: 'Добавить персонажа' }).waitFor();
});

test('private and missing rosters stay inaccessible and failed loads can be retried', async t => {
  const guest = await sitePage(t);
  let privateReads = 0;
  guest.on('request', req => {
    if (req.url().includes('/api/v1' + path)) privateReads++;
  });
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(new URL(guest.url()).searchParams.get('redirect'), path);
  assert.equal(privateReads, 0);

  const page = await sitePage(t, { member: true });
  await fixture(page, { data: [] });
  await page.route(api + '/guilds/8', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.route(api + path, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  await page.getByText('Не удалось загрузить гильдию.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('Не удалось загрузить состав гильдии.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('В гильдии пока никого нет.').waitFor();
  for (const status of [403, 404]) {
    await page.route(api + path, route => route.fulfill({ status, json: {} }), { times: 1 });
    await page.reload();
    await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
    assert.equal(new URL(page.url()).pathname, path);
    assert.equal(await page.getByRole('searchbox').count(), 0);
  }
  await page.route(api + '/guilds/8', route => route.fulfill({ status: 404, json: {} }));
  await page.reload();
  await page.waitForURL(url => url.pathname === '/guilds');
});

test('switching guilds isolates pending requests and supports roles and classes from older roster responses', async t => {
  const page = await sitePage(t, { member: true });
  const second = { id: 9, name: 'Южный ветер', game_id: 4 };
  const oldRoster = Promise.withResolvers();
  await fixture(page);
  await page.route(api + '/user/guilds?*', route => route.fulfill({ json: { data: [guild, second] } }));
  await page.route(api + path, async route => {
    await oldRoster.promise;
    return route.fulfill({ json: { data: members, meta: { my_permission_slugs: ['manage-shadow-members'] } } });
  });
  await page.route(api + '/guilds/9', route => route.fulfill({ json: { data: second } }));
  await page.route(api + '/guilds/9/roster', route => route.fulfill({ json: { data: [members[2]] } }));
  await page.route(api + '/games/4/game-classes', route => route.fulfill({ status: 503, json: {} }));
  const started = page.waitForRequest(req => req.url().endsWith('/api/v1' + path));
  await page.goto(origin + path);
  await started;
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  await sidebar.getByRole('button', { name: second.name }).click();
  await sidebar.locator('a[href="/guilds/9/roster"]').click();
  const list = page.getByRole('list', { name: 'Участники гильдии' });
  await list.getByRole('heading', { name: 'Лин' }).waitFor();
  const finished = page.waitForEvent('requestfinished', req => req.url().endsWith('/api/v1' + path));
  oldRoster.resolve();
  await finished;
  await page.getByRole('button', { name: 'Фильтры' }).click();
  await page.getByLabel('Роль в гильдии', { exact: true }).click();
  await page.getByRole('option', { name: 'Участник', exact: true }).click();
  await page.getByLabel('Классы', { exact: true }).click();
  await page.getByRole('menu').getByRole('checkbox', { name: 'Лучник' }).check();
  await page.keyboard.press('Escape');
  await list.getByRole('heading', { name: 'Лин' }).waitFor();
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Лин']);
  assert.equal(await page.getByRole('button', { name: 'Добавить персонажа' }).count(), 0);
  assert.equal(await list.getByRole('link').getAttribute('href'), '/guilds/9/roster/53');
});
