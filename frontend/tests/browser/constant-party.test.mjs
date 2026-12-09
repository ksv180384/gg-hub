import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/constant-parties/17';
const api = '**/api/v1/constant-parties/17';
const leader = { id: 41, name: 'Астра', avatar_url: '/assets/images/1.webp' };
const member = { id: 42, name: 'Луна' };
const former = { id: 43, name: 'Иней' };
const roster = [
  { id: 1, character_id: 41, character: leader, role: 'leader', can_manage_storage: true },
  { id: 2, character_id: 42, character: member, role: 'member', can_manage_storage: false },
];
const item = { id: 12, name: 'Клинок', quantity: 3, grants_count: 4, tier_id: null, description: 'Награда за рейд' };
const date = '2026-05-12T08:00:00Z';
const grants = Array.from({ length: 6 }, (_, i) => ({
  id: i + 1, item: { name: 'Трофей ' + (i + 1) }, quantity: 2, reason: 'Награда',
  granted_by_character: leader, granted_at: i === 0 ? date : '2026-05-11T07:00:00Z',
}));
const entries = [
  { id: 8, action: 'item_created', item_name: 'Клинок', actor_character_name: 'Астра', created_at: date, new_value: { quantity: 3 } },
  { id: 7, action: 'member_joined', actor_character_name: 'Астра', recipient_character_name: 'Луна', created_at: '2026-05-11T10:00:00Z' },
];

async function setup(t, { role = 'leader', width = 1440, name = 'Северный ветер' } = {}) {
  const page = await sitePage(t, { member: true, width });
  const me = role === 'leader' ? roster[0] : { ...roster[1], can_manage_storage: role === 'manager' };
  const party = {
    id: 17, name, leader_character_id: leader.id, leader,
    server: { name: 'Starfall' }, localization: { name: 'Европа' },
    members: roster, my_member: me,
  };
  await page.route('**/api/v1/user', route => route.fulfill({
    json: { id: 9, name: 'Участник', email: 'member@example.test', guild_ids: [8], theme_preference: width < 768 ? 'light' : 'dark' },
  }));
  await page.route('**/api/v1/constant-parties?game_id=4', route => route.fulfill({ json: { data: [party], invitations: [] } }));
  await page.route(api + '?game_id=4', route => route.fulfill({ json: { data: party } }));
  await page.route(api + '/storage/context', route => route.fulfill({
    json: { data: { my_member_id: me.id, my_character_id: me.character_id, can_manage_storage: me.can_manage_storage } },
  }));
  await page.route(api + '/storage/former-members', route => route.fulfill({
    json: { data: [{ id: 3, character_id: former.id, character: former, left_at: date }] },
  }));
  await page.route(api + '/storage/items', route => route.fulfill({ json: { data: [item] } }));
  await page.route(api + '/storage/characters/*/grants', route => route.fulfill({
    json: { data: route.request().url().includes('/41/') ? grants : [] },
  }));
  await page.route(api + '/invitations', route => route.fulfill({ json: {
    data: [{ id: 9, invited_character: { name: 'Руна' }, status: 'pending', message: 'На рейд', created_at: date }],
  } }));
  return page;
}

function appearance(locator) {
  return locator.evaluate(node => {
    const style = getComputedStyle(node);
    return [node.clientWidth, style.backgroundColor, style.color, style.borderColor];
  });
}

test('leader adds a shadow and reviews an existing member before requesting a merge', async t => {
  const page = await setup(t);
  const members = [...roster];
  const party = {
    id: 17, name: 'Северный ветер', game_id: 4, leader_character_id: leader.id,
    members, my_member: roster[0], server: { name: 'Starfall' },
  };
  const writes = [];
  await page.route(api + '?game_id=4', route => route.fulfill({ json: { data: party } }));
  await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: { id: 4, max_classes_per_character: 1 } } }));
  await page.route('**/api/v1/games/4/game-classes', route => route.fulfill({ json: { data: [] } }));
  await page.route(api + '/shadow-members', route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    const shadow = {
      id: 5, role: 'member', character_id: 45, joined_at: date, shadow_party_id: 17,
      character: { id: 45, name: input.name, user_id: null }, can_manage_storage: false,
    };
    members.push(shadow);
    return route.fulfill({ status: 201, json: { data: shadow } });
  });
  await page.route(api + '/shadow-members/candidates?*', route => route.fulfill({ json: { data: [member] } }));
  await page.route(api + '/shadow-members/45/link', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { path: null, expires_at: date } });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Добавить персонажа без аккаунта' }).click();
  assert.equal(await page.getByRole('dialog').getByRole('tab').count(), 0);
  await page.getByRole('textbox', { name: 'Ник персонажа', exact: true }).fill('Лис');
  await page.getByRole('button', { name: 'Добавить в состав' }).click();
  await page.getByRole('heading', { name: 'Лис', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Управление участником' }).click();
  assert.equal(await page.getByRole('menuitem', { name: 'Передать лидерство' }).count(), 0);
  await page.getByRole('menuitem', { name: 'Привязать к игроку' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Ник реального персонажа').fill('Луна');
  await dialog.getByRole('button', { name: 'Луна' }).click();
  await dialog.getByText(/уже в составе/).waitFor();
  await dialog.getByRole('button', { name: 'Отправить запрос владельцу' }).click();
  await dialog.getByText('Запрос отправлен владельцу персонажа «Луна».').waitFor();
  assert.deepEqual(writes, [{ name: 'Лис', game_class_ids: [] }, { character_id: 42, merge_member_id: 2 }]);
});

for (const width of [390, 1440]) {
  test(`leader creates a local card directly from the party roster at ${width}px`, async t => {
    const page = await setup(t, { width });
    const candidate = { id: 45, name: 'Фенек', user_id: null };
    const members = [...roster];
    const writes = [];
    await page.route(api + '?game_id=4', route => route.fulfill({ json: { data: {
      id: 17, game_id: 4, name: 'КП', leader_character_id: leader.id, leader, members, my_member: roster[0],
    } } }));
    await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: { id: 4 } } }));
    await page.route('**/api/v1/games/4/game-classes', route => route.fulfill({ json: { data: [] } }));
    await page.route(api + '/shadow-members', route => {
      writes.push(route.request().postDataJSON());
      const added = {
        id: 5, role: 'member', character_id: 45, character: candidate, shadow_party_id: 17, can_manage_storage: false,
      };
      members.push(added);
      return route.fulfill({ status: 201, json: { data: added } });
    });
    await page.goto(origin + path);
    const picker = page.getByRole('region', { name: 'Персонажи', exact: true });
    const invite = picker.getByRole('button', { name: 'Пригласить', exact: true });
    const style = await invite.evaluate(button => {
      const { backgroundColor, borderTopWidth } = getComputedStyle(button);
      return { backgroundColor, borderTopWidth, height: button.getBoundingClientRect().height };
    });
    assert.ok(style.height >= 40 && parseFloat(style.borderTopWidth) > 0);
    assert.notEqual(style.backgroundColor, 'rgba(0, 0, 0, 0)');
    await invite.press('Enter');
    const invitation = page.getByRole('dialog', { name: 'Пригласить персонажа' });
    await invitation.getByLabel('Ник персонажа').waitFor();
    await invitation.press('Escape');
    await invitation.waitFor({ state: 'hidden' });
    const action = picker.getByRole('button', { name: 'Добавить персонажа без аккаунта' });
    await action.waitFor();
    const button = await action.boundingBox();
    const container = await picker.boundingBox();
    assert.ok(button.height >= 44 && button.width > container.width * 0.8);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await action.click();
    const dialog = page.getByRole('dialog');
    assert.equal(await dialog.getByRole('tab').count(), 0);
    const save = dialog.getByRole('button', { name: 'Добавить в состав' });
    assert.ok(await save.isDisabled());
    await dialog.getByLabel('Ник персонажа').fill(' Фенек ');
    await save.click();
    await page.getByRole('heading', { name: 'Фенек' }).waitFor();
    await page.getByRole('button', { name: 'Управление участником' }).click();
    await page.getByRole('menuitem', { name: 'Привязать к игроку' }).waitFor();
    assert.deepEqual(writes, [{ name: 'Фенек', game_class_ids: [] }]);
  });
}

test('legacy shared shadow keeps its claim controls in the owning party', async t => {
  const page = await setup(t);
  const legacyMember = {
    id: 5, role: 'member', character_id: 45, shadow_party_id: 23, character: { id: 45, name: 'Фенек', user_id: null },
  };
  await page.route(api + '?game_id=4', route => route.fulfill({ json: { data: {
    id: 17, game_id: 4, name: 'Северный ветер', leader_character_id: leader.id, leader,
    members: [...roster, legacyMember], my_member: roster[0],
  } } }));
  await page.goto(origin + path);
  await page.getByRole('button', { name: /Фенек/ }).first().click();
  await page.getByRole('heading', { name: 'Фенек' }).waitFor();
  await page.getByText('Привязка через другую КП', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Управление участником' }).click();
  await page.getByRole('menuitem', { name: 'Исключить из КП' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Привязать к игроку' }).count(), 0);
});

test('owner reviews the party and both character names before confirming a claim', async t => {
  const page = await sitePage(t, { member: true });
  const token = 'a'.repeat(64);
  let confirmations = 0;
  await page.route('**/api/v1/party-claims/45/preview', route => route.fulfill({ json: {
    party_id: 17, party: 'Северный ветер', name: 'Лис', target_name: 'Луна',
    version: 'v'.repeat(64), server: 'Starfall', expires_at: date, in_party: true,
  } }));
  await page.route('**/api/v1/party-claims/45/confirm', route => {
    assert.deepEqual(route.request().postDataJSON(), { token, version: 'v'.repeat(64) });
    confirmations++;
    return route.fulfill({ json: { party_id: 17, completed: true } });
  });
  await page.goto(origin + '/claim-party-character/45#' + token);
  await page.getByText(/История карточки «Лис» будет доступна у персонажа «Луна»/).waitFor();
  await page.getByText('Дата вступления сохранится. После переноса истории карточка без аккаунта будет удалена.').waitFor();
  assert.equal(confirmations, 0);
  await page.getByRole('button', { name: 'Подтвердить привязку' }).click();
  await page.getByRole('link', { name: 'Открыть состав КП' }).waitFor();
  assert.equal(confirmations, 1);
});

test('a guest can register from a party claim and return to the exact invitation', async t => {
  const page = await sitePage(t);
  const token = 'b'.repeat(64);
  const claimPath = '/claim-party-character/45#' + token;
  await page.route('**/api/v1/party-claims/45/preview', route => route.fulfill({ json: {
    party_id: 17, party: 'Северный ветер', name: 'Лис', server: 'Starfall',
    expires_at: new Date(Date.now() + 86400000).toISOString(),
  } }));
  await page.goto(origin + claimPath);
  await page.getByRole('link', { name: 'Зарегистрироваться', exact: true }).click();
  await page.waitForURL('**/register');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('guild-shadow-claim-return')));
  assert.equal(saved.path, claimPath);
  assert.ok(saved.expiresAt > Date.now());
});

test('the party opens from its card with the home shell, roster filters and dated grants', async t => {
  const page = await setup(t);
  await page.goto(origin);
  const banner = page.getByRole('banner');
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  await sidebar.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  const home = await Promise.all([appearance(banner), appearance(sidebar)]);
  await page.goto(origin + '/my-constant-parties');
  await page.getByRole('link', { name: 'Северный ветер', exact: true }).click();
  const party = page.getByRole('region', { name: 'Постоянная группа', exact: true });
  await party.getByRole('heading', { name: 'Северный ветер' }).waitFor();
  assert.deepEqual(await Promise.all([appearance(banner), appearance(sidebar)]), home);
  await party.getByText('Европа · Starfall').waitFor();
  const history = party.getByRole('region', { name: 'История полученных предметов' });
  await history.getByText('Трофей 1', { exact: true }).waitFor();
  assert.equal(await history.getByText('Трофей 6').count(), 0);
  await history.getByRole('button', { name: 'Показать ещё' }).click();
  await history.getByText('Трофей 6').waitFor();
  const day = history.getByRole('region', { name: /12 мая/ });
  assert.ok(await day.getByRole('button', { name: 'К следующей дате' }).isEnabled());
  await history.getByRole('searchbox').fill('Трофей 4');
  await history.getByText('Трофей 1', { exact: true }).waitFor({ state: 'hidden' });
  await history.getByText('Трофей 4').waitFor();
  await history.getByRole('button', { name: 'Фильтры' }).click();
  await history.getByRole('button', { name: 'Выберите период' }).waitFor();

  const picker = party.getByRole('region', { name: 'Персонажи' });
  await picker.getByRole('button', { name: 'Неактивные', exact: true }).click();
  await party.getByRole('heading', { name: 'Иней', exact: true }).waitFor();
  assert.equal(await picker.getByRole('button', { name: 'Луна' }).count(), 0);
  assert.equal(await history.getByRole('searchbox').inputValue(), '');
  await history.getByText('Полученных предметов не найдено.').waitFor();
  await picker.getByRole('button', { name: 'Все', exact: true }).click();
  await picker.getByRole('button', { name: 'Луна' }).click();
  await party.getByRole('button', { name: 'Управление участником' }).click();
  await page.getByRole('menuitem', { name: 'Передать лидерство' }).click();
  const dialog = page.getByRole('dialog', { name: 'Передать лидерство?' });
  await dialog.getByText(/«Луна» станет лидером/).waitFor();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await party.getByRole('tab', { name: 'Хранилище' }).click();
  await party.getByRole('button', { name: 'Распустить КП' }).click();
  const dissolve = page.getByRole('dialog', { name: 'Распустить КП?' });
  await dissolve.getByRole('button', { name: 'Отмена' }).click();
  await party.getByRole('link', { name: 'Мои КП', exact: true }).click();
  await page.waitForURL('**/my-constant-parties');
});

test('storage managers create, edit and grant items with validated quantities', async t => {
  const page = await setup(t, { role: 'manager' });
  let items = [item, { ...item, id: 13, name: 'Зелье', quantity: 0 }];
  const writes = [];
  await page.route(api + '/storage/items', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: items } });
    const payload = route.request().postDataJSON();
    writes.push(payload);
    const added = { ...item, ...payload, id: 14 };
    items.push(added);
    return route.fulfill({ json: { data: added } });
  });
  await page.route(api + '/storage/items/14', route => {
    const payload = route.request().postDataJSON();
    writes.push(payload);
    const updated = { ...items[2], ...payload };
    items[2] = updated;
    return route.fulfill({ json: { data: updated } });
  });
  await page.route(api + '/storage/grants', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: { id: 3 } } });
  });
  await page.goto(origin + path);
  await page.getByRole('tab', { name: 'Хранилище' }).click();
  await page.getByRole('button', { name: 'Добавить предмет' }).click();
  const add = page.getByRole('dialog', { name: 'Добавить предмет' });
  await add.getByLabel('Название').fill('  Кристалл  ');
  await add.getByLabel('Начальный остаток').fill('-1');
  assert.ok(await add.getByRole('button', { name: 'Добавить', exact: true }).isDisabled());
  await add.getByRole('checkbox', { name: 'Без ограничения' }).click();
  await add.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByRole('heading', { name: 'Кристалл' }).waitFor();
  assert.deepEqual(writes[0], { name: 'Кристалл', quantity: null, actor_character_id: 42 });
  await page.getByRole('button', { name: 'Редактировать предмет «Кристалл»' }).click();
  const edit = page.getByRole('dialog', { name: 'Редактировать предмет' });
  assert.ok(await edit.getByRole('checkbox', { name: 'Без ограничения' }).isChecked());
  await edit.getByRole('checkbox', { name: 'Без ограничения' }).click();
  await edit.getByLabel('Остаток').fill('7');
  await edit.getByRole('button', { name: 'Сохранить' }).click();
  await page.getByText(/Остаток: 7/).waitFor();
  assert.equal(writes[1].quantity, 7);
  await page.getByRole('button', { name: 'Выдать предмет' }).click();
  const grant = page.getByRole('dialog', { name: 'Выдать предмет' });
  await grant.getByRole('button', { name: 'Предмет', exact: true }).click();
  assert.ok(await page.getByRole('button', { name: /Зелье · остаток/ }).isDisabled());
  await page.getByRole('button', { name: /Клинок · остаток/ }).click();
  await grant.getByRole('button', { name: 'Получатель', exact: true }).click();
  await page.getByRole('button', { name: 'Луна', exact: true }).click();
  const amount = grant.getByLabel('Количество');
  assert.equal(await amount.inputValue(), '1');
  await amount.fill('4');
  assert.ok(await grant.getByRole('button', { name: 'Выдать', exact: true }).isDisabled());
  await amount.fill('2');
  await grant.getByLabel(/Причина/).fill('  Рейд  ');
  await grant.getByRole('button', { name: 'Выдать', exact: true }).click();
  await grant.waitFor({ state: 'hidden' });
  assert.deepEqual(writes[2], { item_id: 12, received_by_character_id: 42, granted_by_character_id: 42, quantity: 2, reason: 'Рейд' });
});

test('managers can filter invitations and invite a character with a message', async t => {
  const page = await setup(t, { role: 'manager' });
  const writes = [];
  await page.route(api + '/invitations/candidates?query=*', route => route.fulfill({ json: { data: [{ id: 44, name: 'Руна' }] } }));
  await page.route(api + '/invitations', route => {
    if (route.request().method() === 'GET') return route.fallback();
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) return route.fulfill({ status: 422, json: { message: 'Не удалось отправить приглашение.' } });
    return route.fulfill({ json: { data: { id: 10 } } });
  });
  await page.goto(origin + path);
  await page.getByRole('tab', { name: 'Приглашения' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Приглашения' });
  await panel.getByLabel('Статус').click();
  await page.getByRole('option', { name: 'Принято', exact: true }).click();
  await panel.getByText('Приглашений с выбранным статусом нет.').waitFor();
  await panel.getByRole('button', { name: 'Пригласить' }).click();
  const modal = page.getByRole('dialog', { name: 'Пригласить персонажа' });
  await modal.getByLabel('Ник персонажа').fill('Р');
  await modal.getByText('Введите минимум два символа.').waitFor();
  await modal.getByLabel('Ник персонажа').fill('Ру');
  await modal.getByLabel(/Сообщение/).fill('  На рейд  ');
  await modal.getByRole('button', { name: 'Пригласить' }).click();
  await modal.getByRole('alert').getByText('Не удалось отправить приглашение.').waitFor();
  await modal.getByRole('button', { name: 'Пригласить' }).click();
  await modal.waitFor({ state: 'hidden' });
  assert.deepEqual(writes[1], { character_id: 44, message: 'На рейд' });
});

test('mobile members see the home navigation, dated log and read-only storage, and can leave from the log', async t => {
  const page = await setup(t, { width: 320, role: 'member', name: 'Ветер'.repeat(15) });
  const queries = [];
  await page.route(api + '/storage/logs?*', route => {
    const params = new URL(route.request().url()).searchParams;
    queries.push(Object.fromEntries(params));
    return route.fulfill({ json: { data: entries, meta: { current_page: Number(params.get('page')), last_page: 2 } } });
  });
  const leaves = [];
  await page.route(api + '/members/2', route => {
    leaves.push(route.request().method());
    return route.fulfill({ json: { message: 'Готово' } });
  });
  await page.goto(origin);
  const banner = page.getByRole('banner');
  await page.getByRole('button', { name: 'Меню пользователя' }).waitFor();
  const home = await appearance(banner);
  await page.goto(origin + path);
  await page.getByRole('heading', { level: 1 }).waitFor();
  assert.deepEqual(await appearance(banner), home);
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  const menu = page.getByRole('dialog', { name: 'Меню' });
  await menu.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  await menu.getByLabel('Закрыть').click();
  assert.equal(await page.getByRole('button', { name: 'Пригласить', exact: true }).count(), 0);
  assert.equal(await page.getByRole('tab', { name: 'Приглашения' }).count(), 0);
  await page.getByRole('tab', { name: 'Хранилище' }).click();
  await page.getByRole('heading', { name: 'Клинок' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Добавить предмет|Выдать предмет|Редактировать предмет/ }).count(), 0);
  await page.getByRole('tab', { name: 'Журнал', exact: true }).click();
  const log = page.getByRole('tabpanel', { name: 'Журнал' });
  const day = log.getByRole('region', { name: /12 мая/ });
  await day.getByText(/Добавлен предмет/).waitFor();
  assert.ok(await day.getByRole('button', { name: 'К следующей дате' }).isEnabled());
  await log.getByRole('button', { name: 'Следующая страница' }).click();
  await log.getByText('2 из 2').waitFor();
  await log.getByLabel('Порядок записей').click();
  await page.getByRole('option', { name: 'Сначала старые' }).click();
  await log.getByText('1 из 2').waitFor();
  assert.deepEqual(queries.at(-1), { page: '1', sort: 'asc' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Покинуть КП', exact: true }).click();
  let modal = page.getByRole('dialog', { name: 'Покинуть КП?' });
  await modal.getByText(/выдачи хранятся в истории 1 год со дня записи/).waitFor();
  await modal.getByRole('button', { name: 'Отмена' }).click();
  assert.deepEqual(leaves, []);
  await page.getByRole('button', { name: 'Покинуть КП', exact: true }).click();
  await modal.getByRole('button', { name: 'Покинуть', exact: true }).click();
  await page.waitForURL('**/my-constant-parties');
  assert.deepEqual(leaves, ['DELETE']);
});

test('failed entry can be retried, nonmembers and guests cannot use the party workspace', async t => {
  const page = await setup(t);
  await page.route(api + '?game_id=4', route => route.fulfill({ status: 503, json: { message: 'КП временно недоступна.' } }), { times: 1 });
  await page.goto(origin + path);
  await page.getByRole('alert').getByText('КП временно недоступна.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('tab', { name: 'Состав' }).waitFor();
  await page.route(api + '?game_id=4', route => route.fulfill({ status: 403, json: { message: 'Нет доступа' } }));
  await page.reload();
  await page.getByRole('alert').getByText('Нет доступа').waitFor();
  assert.equal(await page.getByRole('tab').count(), 0);
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path);
});

test('chat follows the feature flag and sends messages as the active character when enabled', async t => {
  const page = await setup(t, { role: 'member', width: 390 });
  const messages = [{ id: 1, character_id: 41, character: leader, body: 'Встречаемся у входа', created_at: date }];
  let reads = 0;
  const writes = [];
  await page.route(api + '/chat/messages', route => {
    if (route.request().method() === 'GET') {
      reads++;
      return route.fulfill({ json: { data: messages } });
    }
    const payload = route.request().postDataJSON();
    writes.push(payload);
    return route.fulfill({ json: { data: { ...payload, id: 2, character: member, created_at: date, delivery_status: 'sent' } } });
  });
  await page.goto(origin + path);
  await page.getByRole('tab', { name: 'Состав' }).waitFor();
  const tab = page.getByRole('tab', { name: 'Чат', exact: true });
  if (!await tab.count()) {
    assert.notEqual(process.env.PARTY_CHAT_EXPECTED, '1');
    assert.equal(await page.getByText(/Сообщения чата КП хранятся/).count(), 0);
    assert.equal(reads, 0);
    return;
  }
  await tab.click();
  const panel = page.getByRole('tabpanel', { name: 'Чат' });
  await panel.getByText(/Сообщения чата КП хранятся 3 месяца/).waitFor();
  await panel.getByText('Встречаемся у входа').waitFor();
  assert.ok(await panel.getByRole('button', { name: 'Отправить' }).isDisabled());
  const composer = panel.getByLabel('Сообщение', { exact: true });
  await composer.fill('  Иду  ');
  await composer.press('Enter');
  await panel.getByText('Иду', { exact: true }).waitFor();
  assert.deepEqual(writes, [{ character_id: 42, body: 'Иду' }]);
  assert.equal(await composer.inputValue(), '');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
