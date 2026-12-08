import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/my-constant-parties';
const listApi = '**/api/v1/constant-parties?game_id=4';
const responsesApi = '**/api/v1/constant-parties/invitations/*/*';
const astra = { id: 41, name: 'Астра', avatar_url: '/assets/images/1.webp' };
const luna = { id: 42, name: 'Луна', avatar_url: null };
const north = {
  id: 17, name: 'Северный ветер',
  server: { name: 'Starfall' }, localization: { name: 'Европа' },
  leader: astra, members_count: 12,
  my_member: { character_id: 41, role: 'leader', can_manage_storage: true },
};
const dawn = {
  id: 18, name: 'Рассвет',
  leader: astra, server: { name: 'Orion' },
  members: [{ character_id: 41, character: astra }, { character_id: 42, character: luna }],
  my_member: { character_id: 42, role: 'member', can_manage_storage: true },
};
const invite = {
  id: 31,
  status: 'pending',
  constant_party_id: 25,
  constant_party: { id: 25, name: 'Созвездие' },
  invited_character: luna,
  invited_by_character: astra,
  message: 'Луна, пойдём с нами в рейд?',
};

function mockList(page, parties, invitations = []) {
  return page.route(listApi, route => route.fulfill({ json: { data: parties, invitations } }));
}

function shell(page, mobile) {
  const side = mobile
    ? page.getByRole('button', { name: 'Открыть меню' })
    : page.getByLabel('Боковое меню', { exact: true });
  return Promise.all([page.getByRole('banner'), side].map(locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return [el.clientWidth, style.backgroundColor, style.color, style.borderColor];
  })));
}

test('desktop home menu opens the game’s groups in server order with membership details and working links', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  await mockList(page, [dawn, north, { id: 19, name: 'Орбита', my_member: { role: 'member' }, members_count: 1 }], [invite]);
  await page.route('**/api/v1/constant-parties/17?game_id=4', route => route.fulfill({ json: { data: north } }));
  await page.goto(origin);
  const userMenu = page.getByRole('button', { name: 'Меню пользователя' });
  await userMenu.waitFor();
  const home = await shell(page, false);
  await userMenu.click();
  await page.getByRole('menuitem', { name: 'Мои КП' }).click();
  await page.waitForURL('**/my-constant-parties');
  const groups = page.getByRole('region', { name: 'Постоянные группы' });
  const leader = groups.getByRole('link', { name: north.name, exact: true });
  await leader.waitFor();
  assert.ok(await page.getByText(/Бывшие участники видны 3 месяца после выхода/).isVisible());
  assert.ok(await page.getByText(/Выдачи предметов КП и их отмены хранятся 1 год/).isVisible());
  assert.ok(await page.getByText(/история состава и остальные записи хранилища КП хранятся 3 месяца/).isVisible());
  assert.deepEqual(await shell(page, false), home);
  assert.deepEqual(await groups.getByRole('heading', { level: 3 }).allTextContents(), [dawn.name, north.name, 'Орбита']);
  await leader.getByText('12 участников').waitFor();
  await leader.getByText('Вы лидер').waitFor();
  await leader.getByText('Европа · Starfall').waitFor();
  assert.equal(await leader.locator('img').getAttribute('src'), astra.avatar_url);
  const manager = groups.getByRole('link', { name: dawn.name });
  await manager.getByText('2 участника').waitFor();
  await manager.getByText('Ваш персонаж · Луна').waitFor();
  await manager.getByText('Управление хранилищем').waitFor();
  const member = groups.getByRole('link', { name: 'Орбита' });
  await member.getByText('1 участник').waitFor();
  await member.getByText('Участник', { exact: true }).waitFor();
  assert.equal(await member.getByText('Управление хранилищем').count(), 0);
  assert.equal(await member.getByText('Лидер группы').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Создать КП' }).getAttribute('href'), path + '/create');
  await leader.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/constant-parties/17');
});

test('mobile cards wrap long content, preserve the home navigation and open the creation form', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: { id: 9, name: 'Участник', email: 'member@example.test', theme_preference: 'light', guild_ids: [8] },
  }));
  const title = 'Север'.repeat(20);
  await mockList(page, [{ ...dawn, name: title }, north], [{ ...invite, message: 'А'.repeat(280) }]);
  await page.goto(origin);
  await page.getByRole('button', { name: 'Меню пользователя' }).waitFor();
  const home = await shell(page, true);
  await page.goto(origin + path);
  const groups = page.getByRole('region', { name: 'Постоянные группы' });
  const first = groups.getByRole('link', { name: title });
  const second = groups.getByRole('link', { name: north.name });
  await first.waitFor();
  assert.deepEqual(await shell(page, true), home);
  const top = await first.boundingBox();
  const below = await second.boundingBox();
  assert.ok(below.y >= top.y + top.height);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  const menu = page.getByRole('dialog', { name: 'Меню' });
  await menu.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  await menu.getByLabel('Закрыть').click();
  await menu.waitFor({ state: 'hidden' });
  await page.getByRole('link', { name: 'Создать КП' }).click();
  await page.waitForURL('**/my-constant-parties/create');
  await page.getByRole('heading', { name: 'Новая КП' }).waitFor();
});

test('responding to an invitation is scoped to its row, can be retried and navigates to the accepted party', async t => {
  const page = await sitePage(t, { member: true });
  const second = { ...invite, id: 32, constant_party_id: 26, constant_party: { id: 26, name: 'Маяк' }, message: null };
  await mockList(page, [north], [invite, second]);
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const writes = [];
  await page.route(responsesApi, async route => {
    assert.equal(route.request().method(), 'POST');
    const action = new URL(route.request().url()).pathname.split('/').slice(-2).join('/');
    writes.push(action);
    if (writes.length === 1) {
      await delayed;
      return route.fulfill({ status: 422, json: { message: 'Персонаж уже состоит в КП.' } });
    }
    return route.fulfill({ json: { data: action === '32/decline'
      ? { ...second, status: 'declined' }
      : { ...invite, status: 'accepted' } } });
  });
  await page.route('**/api/v1/constant-parties/25?game_id=4', route => route.fulfill({ json: { data: { ...north, id: 25, name: 'Созвездие' } } }));
  await page.goto(origin + path);
  const section = page.getByRole('region', { name: 'Приглашения' });
  const forParty = name => section.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const firstRow = forParty('Созвездие');
  const secondRow = forParty('Маяк');
  await firstRow.getByText('Луна', { exact: true }).waitFor();
  await firstRow.getByText('Астра', { exact: true }).waitFor();
  assert.equal(await firstRow.getByRole('blockquote').innerText(), invite.message);
  assert.equal(await secondRow.getByRole('blockquote').count(), 0);
  await firstRow.getByRole('button', { name: 'Принять' }).click();
  assert.ok(await firstRow.getByRole('button', { name: 'Принять' }).isDisabled());
  assert.ok(await firstRow.getByRole('button', { name: 'Отклонить' }).isDisabled());
  assert.ok(await secondRow.getByRole('button', { name: 'Отклонить' }).isEnabled());
  release();
  await firstRow.getByRole('alert').getByText('Персонаж уже состоит в КП.').waitFor();
  assert.equal(await secondRow.getByRole('alert').count(), 0);
  await secondRow.getByRole('button', { name: 'Отклонить' }).click();
  await secondRow.waitFor({ state: 'hidden' });
  await page.getByRole('status').getByText('Приглашение в КП «Маяк» отклонено.').waitFor();
  await page.getByRole('link', { name: north.name }).waitFor();
  await firstRow.getByRole('button', { name: 'Принять' }).click();
  await page.waitForURL('**/constant-parties/25');
  assert.deepEqual(writes, ['31/accept', '32/decline', '31/accept']);
});

test('retrying a failed list distinguishes an empty roster from outstanding invitations', async t => {
  const page = await sitePage(t, { member: true });
  await mockList(page, [], [invite]);
  await page.route(listApi, route => route.fulfill({ status: 503, json: { message: 'КП временно недоступны.' } }), { times: 1 });
  await page.route(responsesApi, route => route.fulfill({ json: { data: { ...invite, status: 'declined' } } }));
  await page.goto(origin + path);
  await page.getByRole('alert').getByText('КП временно недоступны.').waitFor();
  assert.equal(await page.getByText('Ваши персонажи пока не состоят в КП.').count(), 0);
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('Ваши персонажи пока не состоят в КП.').waitFor();
  await page.getByRole('button', { name: 'Отклонить' }).click();
  await page.getByRole('region', { name: 'Приглашения' }).waitFor({ state: 'hidden' });
  await page.getByRole('status').getByText(/отклонено/).waitFor();
  assert.ok(await page.getByRole('link', { name: 'Создать КП' }).isVisible());
});

test('the list requires login and a game context', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path);
  const page = await sitePage(t, { member: true, mode: 'main' });
  const requests = [];
  await page.route('**/api/v1/constant-parties*', route => {
    requests.push(route.request().url());
    return route.fulfill({ json: { data: [], invitations: [] } });
  });
  await page.goto(origin + path);
  await page.getByText('Выберите игру, чтобы посмотреть свои КП.').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Выбрать игру' }).getAttribute('href'), '/games');
  assert.equal(await page.getByRole('link', { name: 'Создать КП' }).count(), 0);
  assert.deepEqual(requests, []);
});
