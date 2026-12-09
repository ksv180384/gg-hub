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
    [path + '/' + id]: { data: member, my_permission_slugs: slugs, ...permissions },
    '/guilds/8/roles': { data: [...roles, { id: 10, name: 'Лидер', slug: 'leader' }] },
    '/tags?guild_id=8': { data: [raid] },
    '/guilds/8/bank/context': { data: { dkp_enabled: dkp, my_permission_slugs: slugs } },
    ['/guilds/8/members/' + id + '/dkp']: { data: { balance: 28 } },
  };
  for (const [endpoint, json] of Object.entries(responses)) {
    await page.route(api + endpoint, route => route.fulfill({ json }));
  }
  await page.route(api + '/guilds/8/bank/members/' + id + '/grants?page=*', route => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    return route.fulfill({ json: {
      data: grants.slice((number - 1) * 5, number * 5),
      meta: { current_page: number, last_page: Math.max(1, Math.ceil(grants.length / 5)) },
    } });
  });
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
  assert.ok(await profile.getByRole('button', { name: 'По ссылке', exact: true }).isVisible());
  assert.equal(await page.getByRole('button', { name: 'Сгенерировать ссылку' }).count(), 0);
  assert.equal(await profile.getByRole('button', { name: 'Исключить из гильдии' }).count(), 0);
  await profile.getByRole('button', { name: 'Архивировать' }).click();
  const archive = page.getByRole('dialog', { name: 'Архивировать участника?' });
  await archive.getByRole('button', { name: 'Отмена' }).click();
  await archive.waitFor({ state: 'hidden' });
});

test('officer searches for another nickname, reviews a conflict and sends or revokes the personal claim', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const shadow = members[1];
  await fixture(page);
  await memberFixture(page, shadow, { slugs: ['link-shadow-members'] });
  const endpoint = api + '/guilds/8/shadow-members/52/claim-link';
  const writes = [];
  let expires = null;
  const target = { id: 67, name: 'Полярис' };
  await page.route(endpoint, route => {
    const request = route.request();
    if (request.method() === 'POST') {
      writes.push(request.postDataJSON());
      expires = '2027-01-08T10:00:00Z';
      return route.fulfill({ status: 201, json: { expires_at: expires, path: null } });
    }
    if (request.method() === 'DELETE') {
      expires = null;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: {
      conflicts: {}, conflicts_version: 'auto', expires_at: expires, requested_character_name: expires && target.name,
    } });
  });
  await page.route(endpoint + '/candidates?*', route => {
    const query = new URL(route.request().url()).searchParams.get('query');
    return route.fulfill({ json: { data: target.name.includes(query) ? [target] : [] } });
  });
  await page.route(endpoint + '?target_character_id=67', route => route.fulfill({ json: {
    conflicts: { coefficient: { label: 'Коэффициент ДКП', shadow: '1', target: '2' } },
    conflicts_version: 'personal', expires_at: null, requested_character_name: null,
  } }));
  await page.goto(origin + path + '/52');
  await page.getByRole('button', { name: 'Выбрать по нику' }).click();
  const dialog = page.getByRole('dialog', { name: 'Привязка по нику' });
  const send = dialog.getByRole('button', { name: 'Отправить запрос владельцу' });
  assert.ok(await send.isDisabled());
  const search = dialog.getByLabel('Ник реального персонажа');
  await search.fill('Чужой');
  await page.getByText('Подходящих персонажей не найдено.').waitFor();
  await search.fill('Пол');
  await page.getByRole('button', { name: target.name }).click();
  await page.getByText(/из карточки «Горлица» перейдут персонажу «Полярис»/).waitFor();
  const keepRole = page.getByRole('radio', { name: /Из карточки игрока/ });
  await keepRole.waitFor();
  assert.ok(await send.isDisabled());
  await keepRole.check();
  await send.click();
  await dialog.getByRole('status').filter({ hasText: 'Запрос отправлен владельцу персонажа «Полярис»' }).waitFor();
  assert.deepEqual(writes, [{ conflicts_version: 'personal', resolutions: { coefficient: 'target' }, target_character_id: 67 }]);
  assert.equal(await page.getByLabel('Ссылка для игрока').count(), 0);
  await page.reload();
  await page.getByRole('button', { name: 'По ссылке', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Привязка по ссылке' });
  await linkDialog.getByText('При генерации ссылки запрос владельцу будет отозван.').waitFor();
  assert.ok(await linkDialog.getByRole('button', { name: 'Сгенерировать ссылку' }).isEnabled());
  assert.equal(await linkDialog.getByRole('button', { name: 'Заменить ссылку' }).count(), 0);
  await linkDialog.getByRole('button', { name: 'Закрыть окно' }).click();
  await page.getByRole('button', { name: 'Выбрать по нику' }).click();
  const status = dialog.getByRole('status').filter({ hasText: 'Запрос отправлен владельцу персонажа «Полярис»' });
  await status.waitFor();
  await dialog.getByRole('button', { name: 'Отозвать', exact: true }).click();
  await status.waitFor({ state: 'hidden' });
  assert.equal(expires, null);
});

for (const width of [320, 1440]) {
  test(`management precedes long grant history and opens link actions in a dialog at ${width}px`, async t => {
    const page = await sitePage(t, { member: true, width });
    await page.addInitScript(() => {
      let copiedText = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async text => { copiedText = text; },
          readText: async () => copiedText,
        },
      });
    });
    const grants = Array.from({ length: 51 }, (_, index) => ({
      id: index + 1, item: { name: 'Предмет ' + (index + 1) }, quantity: 1,
      granted_at: '2026-12-01T10:00:00Z', reason: 'За участие в осаде',
    }));
    await fixture(page);
    await memberFixture(page, members[1], { slugs: ['link-shadow-members', 'manage-shadow-members'], grants });
    const endpoint = api + '/guilds/8/shadow-members/52/claim-link';
    const linkPath = '/claim-character/52#' + 'a'.repeat(64);
    let expires = null;
    let issued = 0;
    await page.route(endpoint, route => {
      if (route.request().method() === 'POST') {
        issued++;
        expires = '2027-01-08T10:00:00Z';
        return route.fulfill({ status: 201, json: { expires_at: expires, path: linkPath } });
      }
      return route.fulfill({ json: { conflicts: {}, conflicts_version: 'auto', expires_at: expires } });
    });
    await page.goto(origin + path + '/52');
    const management = page.getByRole('region', { name: 'Управление участником' });
    const history = page.getByRole('region', { name: 'Предметы от гильдии' });
    const list = history.getByRole('list', { name: 'Выданные предметы' });
    await list.getByText('Предмет 1', { exact: true }).waitFor();
    assert.equal(await list.getByRole('listitem').count(), 5);
    const panel = await management.boundingBox();
    assert.ok(panel.y >= 0 && panel.y + panel.height <= (await page.viewportSize()).height);
    assert.ok(panel.y + panel.height <= (await history.boundingBox()).y);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const trigger = management.getByRole('button', { name: 'По ссылке', exact: true });
    await trigger.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Привязка по ссылке' });
    await dialog.getByText(members[1].name, { exact: true }).waitFor();
    assert.equal(await dialog.getByLabel('Ник реального персонажа').count(), 0);
    assert.equal(issued, 0);
    const generate = dialog.getByRole('button', { name: 'Сгенерировать ссылку', exact: true });
    const replace = dialog.getByRole('button', { name: 'Заменить ссылку', exact: true });
    await generate.click();
    const field = dialog.getByLabel('Ссылка для игрока');
    await field.waitFor();
    assert.ok((await field.inputValue()).endsWith(linkPath));
    assert.ok(await replace.isEnabled());
    await dialog.getByRole('button', { name: 'Копировать', exact: true }).click();
    await dialog.getByRole('button', { name: 'Скопировано', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await field.inputValue());
    await dialog.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'По ссылке');
    await trigger.click();
    await field.waitFor();
    assert.equal(issued, 1);
    await page.reload();
    await trigger.click();
    await dialog.getByText('При генерации новой ссылки прежняя перестанет действовать.').waitFor();
    assert.equal(await field.count(), 0);
    assert.equal(await replace.count(), 0);
    assert.ok(await generate.isEnabled());
    assert.equal(issued, 1);
    await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
    await management.getByRole('button', { name: 'Выбрать по нику' }).click();
    const nameDialog = page.getByRole('dialog', { name: 'Привязка по нику' });
    await nameDialog.getByLabel('Ник реального персонажа').waitFor();
    assert.equal(await nameDialog.getByLabel('Ссылка для игрока').count(), 0);
    await nameDialog.getByRole('button', { name: 'Закрыть окно' }).click();
    const pages = history.getByRole('navigation', { name: 'Страницы выдач' });
    assert.ok(await pages.getByRole('button', { name: 'Предыдущая страница выдач' }).isDisabled());
    await page.route(api + '/guilds/8/bank/members/52/grants?page=2', route => route.fulfill({
      status: 503, json: { message: 'Хранилище временно недоступно' },
    }), { times: 1 });
    await pages.getByRole('button', { name: 'Следующая страница выдач' }).click();
    await history.getByRole('alert').waitFor();
    await history.getByRole('button', { name: 'Повторить' }).click();
    await list.getByText('Предмет 6', { exact: true }).waitFor();
    await pages.getByText('Страница 2 из 11').waitFor();
    assert.equal(await list.getByText('Предмет 1', { exact: true }).count(), 0);
    await pages.getByRole('button', { name: 'Предыдущая страница выдач' }).click();
    await list.getByText('Предмет 1', { exact: true }).waitFor();
  });
}

test('owner opens a personal guild claim from their inbox and confirms the two different names', async t => {
  const page = await sitePage(t, { member: true });
  const token = 'd'.repeat(64);
  const notification = {
    id: 21, link: '/claim-character/52#' + token, read_at: '2026-12-09T10:00:00Z',
    message: 'Гильдия предлагает привязать Горлицу к Полярису.',
  };
  await page.route(api + '/notifications?*', route => route.fulfill({ json: {
    data: [notification], current_page: 1, last_page: 1, unread_count: 0,
  } }));
  await page.route(api + '/shadow-claims/52/preview', route => {
    assert.deepEqual(route.request().postDataJSON(), { token });
    return route.fulfill({ json: {
      personal: true, guild: guild.name, name: 'Горлица', game: 'Игра', localization: 'RU', server: 'Север',
      expires_at: '2027-01-08T10:00:00Z', version: 'v'.repeat(64),
      existing_character: { id: 67, name: 'Полярис', classes: [], dkp: null },
    } });
  });
  let confirms = 0;
  await page.route(api + '/shadow-claims/52/confirm', route => {
    const request = route.request().postDataJSON();
    assert.equal(request.token, token);
    assert.equal(request.confirmed, true);
    confirms++;
    return route.fulfill({ json: { guild_id: 8, character_id: 67 } });
  });
  await fixture(page);
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Оповещения', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть запрос привязки' }).click();
  await page.getByRole('heading', { name: 'Горлица · Северный ветер' }).waitFor();
  await page.getByText('История будет связана с вашим персонажем Полярис.').waitFor();
  assert.equal(confirms, 0);
  await page.getByRole('button', { name: 'Подтвердить персонажа' }).click();
  const result = page.getByRole('link', { name: 'Открыть карточку в составе' });
  await result.waitFor();
  assert.equal(await result.getAttribute('href'), '/guilds/8/roster/67');
  assert.equal(confirms, 1);
});

test('renaming from the profile uses only the nickname and the shadow management permission', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const shadow = { ...members[1] };
  await fixture(page);
  await memberFixture(page, shadow, { slugs: ['link-shadow-members'] });
  const profile = page.getByRole('region', { name: 'Участник гильдии', exact: true });
  const edit = profile.getByRole('button', { name: 'Изменить ник', exact: true });
  const visit = member => page.goto(origin + path + '/' + member.character_id);
  await visit(shadow);
  await profile.getByRole('heading', { name: shadow.name }).waitFor();
  assert.equal(await edit.count(), 0);
  const manage = { slugs: ['manage-shadow-members'] };
  await memberFixture(page, members[0], manage);
  await visit(members[0]);
  await profile.getByRole('heading', { name: members[0].name }).waitFor();
  assert.equal(await edit.count(), 0);

  await memberFixture(page, shadow, manage);
  await page.route(api + '/guilds/8/bank/context', route => route.fulfill({ status: 503, json: {} }));
  const requests = [];
  await page.route(api + '/guilds/8/shadow-members/' + shadow.character_id, route => {
    assert.equal(route.request().method(), 'PATCH');
    const payload = route.request().postDataJSON();
    requests.push(payload);
    if (!payload.allow_duplicate) {
      return route.fulfill({ status: 422, json: {
        message: 'Такой ник уже есть.',
        errors: { allow_duplicate: ['Такой ник уже есть.'] },
      } });
    }
    shadow.name = payload.name;
    return route.fulfill({ json: { data: shadow } });
  });
  await visit(shadow);
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Изменить ник' });
  const input = dialog.getByLabel('Ник персонажа');
  const save = dialog.getByRole('button', { name: 'Сохранить', exact: true });
  assert.equal(await input.inputValue(), shadow.name);
  await input.fill('   ');
  assert.ok(await save.isDisabled());
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(requests.length, 0);
  await edit.click();
  await input.fill('  Луна  ');
  await save.click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByRole('button', { name: 'Сохранить совпадающий ник' }).click();
  await profile.getByRole('heading', { name: 'Луна', level: 1 }).waitFor();
  assert.deepEqual(requests, [{ name: 'Луна' }, { name: 'Луна', allow_duplicate: true }]);
  await page.reload();
  await profile.getByRole('heading', { name: 'Луна', level: 1 }).waitFor();
  assert.ok(await profile.getByLabel('Классы персонажа').getByText('Маг').isVisible());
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

test('member history keeps the exact DKP account on reload and pagination and can be cleared', async t => {
  const cases = [
    { member: { ...members[0], user_id: 74 }, key: 'user_id', id: '74' },
    { member: members[1], key: 'shadow_character_id', id: '52' },
  ];
  for (const { member, key, id } of cases) {
    const page = await sitePage(t, { member: true });
    await fixture(page);
    await memberFixture(page, member, { dkp: true });
    const queries = [];
    await page.route(api + '/guilds/8/dkp/ledger?*', route => {
      const query = new URL(route.request().url()).searchParams;
      queries.push(query);
      const number = Number(query.get('page'));
      const reason = query.get(key) === id ? 'Операция участника ' + number : 'Общая история';
      return route.fulfill({ json: {
        data: [{ id: number, reason, occurred_at: '2026-10-01T10:00:00Z', source: 'manual', amount: 5 }],
        meta: { current_page: number, last_page: 2, total: 2, per_page: 1 },
      } });
    });
    await page.goto(origin + path + '/' + member.character_id);
    const link = page.getByRole('region', { name: 'Участник гильдии' }).getByRole('link', { name: 'История ДКП' });
    await link.waitFor();
    assert.equal(await page.getByRole('button', { name: 'Изменить баланс' }).count(), 0);
    const href = new URL(await link.getAttribute('href'), origin);
    assert.equal(href.pathname, '/guilds/8/bank/dkp-history');
    assert.equal(href.searchParams.get(key), id);
    await link.click();
    await page.getByText('Операция участника 1').waitFor();
    await page.reload();
    await page.getByText('Операция участника 1').waitFor();
    const clear = page.getByRole('button', { name: 'Снять фильтр по участнику «' + member.name + '»' });
    assert.ok(await clear.isVisible());
    await page.getByRole('button', { name: 'Загрузить ещё' }).click();
    await page.getByText('Операция участника 2').waitFor();
    assert.ok(queries.every(query => query.get(key) === id && !query.has('user_name')));
    await page.getByRole('button', { name: 'Выберите период' }).click();
    const calendar = page.getByRole('grid');
    await calendar.getByText('12', { exact: true }).click();
    const dated = page.waitForRequest(request => {
      const query = new URL(request.url()).searchParams;
      return request.url().includes('/dkp/ledger?') && query.has('occurred_to');
    });
    await calendar.getByText('14', { exact: true }).click();
    const range = new URL((await dated).url()).searchParams;
    assert.ok(range.get('occurred_from').endsWith('-12'));
    assert.ok(range.get('occurred_to').endsWith('-14'));
    assert.equal(range.get(key), id);
    await page.keyboard.press('Escape');
    await clear.click();
    await page.getByText('Общая история').waitFor();
    assert.ok(!queries.at(-1).has(key));
    assert.equal(queries.at(-1).get('page'), '1');
    assert.equal(new URL(page.url()).search, '');
    assert.equal(queries.at(-1).get('occurred_to'), range.get('occurred_to'));
    assert.ok(await clear.isHidden());
    const reset = page.waitForRequest(request =>
      request.url().includes('/dkp/ledger?') && !new URL(request.url()).searchParams.has('occurred_from')
    );
    await page.getByRole('button', { name: 'Сбросить фильтр', exact: true }).click();
    await reset;
  }
});
