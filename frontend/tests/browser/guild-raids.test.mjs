import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/raids';
const api = '**/api/v1' + path;
const officers = ['formirovat-reidy', 'udaliat-reidy'];
const characters = [{ id: 12, name: 'Искра' }, { id: 18, name: 'Север' }];
const roster = [...characters, { id: 25, name: 'Маяк' }, { id: 32, name: 'Луна' }].map(({ id, name }) => ({
  character_id: id, name, user_id: id === 32 ? null : id, is_shadow: id === 32,
  avatar_url: null, game_classes: [], tags: [], personal_tags: [],
}));
const root = { id: 1, parent_id: null, name: 'Авангард', sort_order: 0, members_count: 0 };
const leaf = {
  id: 2, parent_id: 1, name: 'Дозор', description: 'Вечерний состав', sort_order: 0,
  leader_character_id: 25, leader: { id: 25, name: 'Маяк' }, is_recruiting: true,
  pending_applications_count: 2, members_count: 2,
};
const other = { id: 3, parent_id: null, name: 'Резерв', sort_order: 1, members_count: 0 };
const openDialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const region = page => page.getByRole('region', { name: 'Рейды · Группы · КП', exact: true });
const raidButton = (page, name) => region(page).getByRole('button', { name, exact: true });
const url = () => origin + path;

async function fixture(page, { rights = [], mine = characters, theme = 'dark', partySize = 5, guildRoster = roster } = {}) {
  const state = {
    tree: [{ ...root }, { ...leaf }, { ...other }],
    members: [
      { character_id: 12, name: 'Искра', slot_index: 50 },
      { character_id: 18, name: 'Север', slot_index: null },
    ],
  };
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Лира', email: 'member@example.test', guild_ids: [8], theme_preference: theme,
  } }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ json: { data: {
    id: 8, name: 'Гильдия теста', game: { party_size: partySize }, my_permission_slugs: rights, my_characters: mine,
  } } }));
  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ json: { data: guildRoster } }));
  await page.route(api, route => route.fulfill({ json: { data: state.tree } }));
  await page.route(api + '/2', route => route.fulfill({ json: { data: { ...state.tree[1], members: state.members } } }));
  return state;
}

test('the raid directory matches home in both themes and shows nested search results and read-only groups on phones', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await fixture(page, { theme });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(url());
    await raidButton(page, leaf.name).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
    assert.equal(await raidButton(page, 'Добавить рейд').count(), 0);
    await raidButton(page, 'Свернуть Авангард').click();
    assert.equal(await raidButton(page, 'Дозор').count(), 0);
    await raidButton(page, 'Развернуть Авангард').click();
    const search = region(page).getByRole('searchbox', { name: 'Поиск рейдов' });
    await search.fill('маяк');
    assert.ok(await raidButton(page, root.name).isVisible());
    assert.equal(await raidButton(page, other.name).count(), 0);
    await search.fill('ничего');
    await raidButton(page, 'Сбросить поиск').click();
    await raidButton(page, leaf.name).click();
    const dialog = openDialog(page, 'Состав рейда');
    const group = dialog.getByRole('region', { name: 'Группа 2', exact: true });
    await group.getByText('Искра').waitFor();
    assert.ok((await group.boundingBox()).width >= (width < 768 ? 136 : 162));
    assert.equal(await dialog.locator('[data-slot-index]').count(), 5);
    assert.ok(await dialog.getByRole('region', { name: 'Без места' }).getByText('Север').isVisible());
    assert.equal(await dialog.getByRole('button', { name: 'Добавить группу' }).count(), 0);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('raid class icons reveal their own names and follow characters into their assigned places', async t => {
  const classesByCharacter = new Map([
    [12, [
      {
        id: 1,
        name: 'Guardian',
        name_ru: 'Страж',
        image: '/storage/guardian.png',
        image_thumb: '/storage/guardian-thumb.png',
      },
      { id: 2, name: 'Spellblade' },
    ]],
    [18, [{ id: 3, name: 'Healer', name_ru: 'Целитель', image: '/storage/healer.png' }]],
    [32, [{ id: 4, name: 'Ranger', name_ru: 'Следопыт', image_thumb: '/storage/missing.png' }]],
  ]);
  const guildRoster = roster.map(person => ({
    ...person,
    game_classes: classesByCharacter.get(person.character_id) ?? [],
  }));

  for (const [width, rights] of [[320, []], [390, officers], [1280, officers]]) {
    const hasTouch = width < 768;
    const page = await sitePage(t, { member: true, width, hasTouch });
    const state = await fixture(page, { guildRoster, rights });
    await page.route('**/storage/*.png', route => {
      if (route.request().url().endsWith('/missing.png')) return route.fulfill({ status: 404 });
      return route.fulfill({
        contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64'),
      });
    });
    await page.goto(url());
    await raidButton(page, leaf.name).click();
    const dialog = openDialog(page, 'Состав рейда');
    const occupied = dialog.locator('[data-slot-index="50"]');
    const icon = (area, name) => area.getByRole('img', { name, exact: true });
    const tooltip = name => page.getByRole('tooltip', { name, exact: true });
    const guardian = icon(occupied, 'Страж');
    await guardian.locator('img[src="/storage/guardian-thumb.png"]').waitFor();
    assert.equal(await occupied.getByRole('img').count(), 2);
    assert.ok(await occupied.getByText('Искра', { exact: true }).isVisible());
    const spellblade = icon(occupied, 'Spellblade');
    assert.ok(await spellblade.getByText('S', { exact: true }).isVisible());
    const nameBox = await occupied.getByText('Искра', { exact: true }).boundingBox();
    const iconBox = await guardian.boundingBox();
    assert.ok(iconBox.y < nameBox.y + nameBox.height && nameBox.y < iconBox.y + iconBox.height);
    const reserve = dialog.getByRole('region', { name: 'Без места' });
    await icon(reserve, 'Целитель').locator('img[src="/storage/healer.png"]').waitFor();
    if (hasTouch) {
      await guardian.tap();
      await tooltip('Страж').waitFor();
      await spellblade.tap();
      await tooltip('Spellblade').waitFor();
      await tooltip('Страж').waitFor({ state: 'hidden' });
      await dialog.getByRole('heading', { name: 'Состав рейда' }).tap();
    } else {
      await guardian.hover();
      await tooltip('Страж').waitFor();
      await spellblade.hover();
      await tooltip('Spellblade').waitFor();
      await dialog.getByRole('heading', { name: 'Состав рейда' }).hover();
    }
    await tooltip('Spellblade').waitFor({ state: 'hidden' });
    if (!rights.length) {
      await guardian.focus();
      await tooltip('Страж').waitFor();
      await page.keyboard.press('Tab');
      await tooltip('Spellblade').waitFor();
      continue;
    }

    if (hasTouch) await dialog.getByRole('button', { name: 'Состав гильдии' }).tap();
    const picker = dialog.getByRole('complementary');
    const classless = picker.getByRole('button', { name: 'Маяк', exact: true });
    assert.ok(await classless.isVisible());
    assert.equal(await classless.getByRole('img').count(), 0);
    const candidate = picker.getByRole('button', { name: /Луна/ });
    await icon(candidate, 'Следопыт').getByText('С', { exact: true }).waitFor();
    await page.route(api + '/2/composition', route => {
      const { members } = route.request().postDataJSON();
      state.members = members.map(member => ({
        ...member,
        name: guildRoster.find(person => person.character_id === member.character_id).name,
      }));
      return route.fulfill({ json: { ...leaf, members: state.members } });
    });
    await candidate.getByText('Луна', { exact: true }).click();
    const emptyPlace = dialog.locator('[data-slot-index="0"]');
    await emptyPlace.getByRole('button', { name: /свободно/ }).click();
    await icon(emptyPlace, 'Следопыт').waitFor();
    assert.ok(await emptyPlace.getByText('Луна', { exact: true }).isVisible());
    assert.equal(state.members.find(member => member.character_id === 32).slot_index, 0);
    assert.equal(await candidate.count(), 0);
  }
});

test('composition preserves legacy slot numbers and unassigned members, swaps, retries and removes on mobile', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const state = await fixture(page, { rights: officers });
  const payloads = [];
  await page.route(api + '/2/composition', route => {
    const { members } = route.request().postDataJSON();
    payloads.push(members);
    if (payloads.length === 1) return route.fulfill({ status: 422, json: { message: 'Изменение не сохранено.' } });
    state.members = members.map(member => ({
      ...member, name: roster.find(person => person.character_id === member.character_id).name,
    }));
    return route.fulfill({ json: { ...leaf, members: state.members } });
  });
  await page.goto(url());
  await raidButton(page, leaf.name).click();
  const dialog = openDialog(page, 'Состав рейда');
  await dialog.locator('[data-slot-index="999"]').waitFor({ state: 'attached' });
  assert.equal(await dialog.locator('[data-slot-index]').count(), 1000);
  assert.equal(await dialog.getByRole('button', { name: 'Все группы' }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('button', { name: 'Состав гильдии' }).click();
  await dialog.getByRole('searchbox').fill('Маяк');
  await dialog.getByRole('button', { name: 'Маяк' }).click();
  await dialog.getByText('Выберите место для персонажа «Маяк»', { exact: true }).waitFor();
  const slot = (group, position) => dialog.getByRole('button', { name: new RegExp('^Группа ' + group + ', место ' + position + ' —') });
  await slot(1, 1).click();
  await dialog.getByRole('alert').getByText('Изменение не сохранено.').waitFor();
  assert.deepEqual(state.members.map(member => member.character_id), [12, 18]);
  await dialog.getByRole('button', { name: 'Повторить' }).click();
  await slot(1, 1).getByText('Маяк').waitFor();
  assert.deepEqual(payloads[1], [
    { character_id: 12, slot_index: 50 }, { character_id: 18, slot_index: null }, { character_id: 25, slot_index: 0 },
  ]);
  await slot(2, 1).click();
  await dialog.getByRole('button', { name: 'Маяк Группа 1' }).click();
  await slot(2, 1).getByText('Маяк').waitFor();
  assert.equal(state.members.find(member => member.character_id === 12).slot_index, 0);
  await dialog.getByRole('region', { name: 'Без места' }).getByRole('button', { name: 'Север', exact: true }).click();
  await slot(2, 2).click();
  await slot(2, 2).getByText('Север').waitFor();
  assert.equal(state.members.find(member => member.character_id === 18).slot_index, 51);
  for (const name of ['Маяк', 'Искра', 'Север']) {
    await dialog.getByRole('button', { name: 'Убрать из рейда — ' + name }).click();
    await dialog.getByRole('button', { name: 'Убрать из рейда — ' + name }).waitFor({ state: 'hidden' });
  }
  assert.deepEqual(payloads.at(-1), []);
  await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
  await raidButton(page, leaf.name).click();
  await slot(1, 1).waitFor();
  assert.equal(await dialog.getByRole('button', { name: /Убрать из рейда/ }).count(), 0);
});

test('officers create and edit a nested raid using eligible parents and leaders, and confirm deletion with its name', async t => {
  const page = await sitePage(t, { member: true });
  const state = await fixture(page, { rights: officers });
  const saves = [];
  let deletes = 0;
  await page.route(api, async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const data = route.request().postDataJSON();
    saves.push(data);
    state.tree.push({ ...other, ...data, id: 4 });
    return route.fulfill({ json: { data: state.tree.at(-1) } });
  });
  await page.route(api + '/4', route => {
    if (route.request().method() === 'DELETE') {
      deletes++;
      state.tree = state.tree.filter(item => item.id !== 4);
      return route.fulfill({ status: 204 });
    }
    const data = route.request().postDataJSON();
    saves.push(data);
    Object.assign(state.tree.at(-1), data);
    return route.fulfill({ json: state.tree.at(-1) });
  });
  await page.goto(url());
  await raidButton(page, 'Действия — Авангард').click();
  await page.getByRole('menuitem', { name: 'Добавить подрейд' }).click();
  const form = openDialog(page, 'Новый рейд');
  await form.getByRole('button', { name: 'Создать рейд' }).click();
  await form.getByRole('alert').waitFor();
  await form.getByLabel('Название рейда').fill('  Ночная смена  ');
  await form.getByLabel('Родительский рейд').click();
  assert.ok(await page.getByRole('option', { name: /Дозор/ }).isDisabled());
  await page.keyboard.press('Escape');
  await form.getByLabel('Лидер рейда').click();
  await page.getByPlaceholder('Найти персонажа').fill('сев');
  await page.getByRole('button', { name: 'Север', exact: true }).click();
  await form.getByRole('button', { name: 'Создать рейд' }).click();
  await raidButton(page, 'Ночная смена').waitFor();
  assert.deepEqual(saves[0], { name: 'Ночная смена', description: null, parent_id: 1, leader_character_id: 18 });
  await raidButton(page, 'Действия — Ночная смена').click();
  await page.getByRole('menuitem', { name: 'Редактировать' }).click();
  const editing = openDialog(page, 'Редактировать рейд');
  await editing.getByLabel('Название рейда').fill('Утренний рейд');
  await editing.getByRole('button', { name: 'Сохранить' }).click();
  await raidButton(page, 'Действия — Утренний рейд').click();
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  const confirm = openDialog(page, 'Удалить рейд?');
  await confirm.getByText(/Утренний рейд/).waitFor();
  await confirm.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(deletes, 0);
  await raidButton(page, 'Действия — Утренний рейд').click();
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
  await confirm.waitFor({ state: 'hidden' });
  await raidButton(page, 'Утренний рейд').waitFor({ state: 'hidden' });
  assert.equal(deletes, 1);
});

test('an application is submitted only after confirming the character and a failed request can be retried', async t => {
  for (const mine of [characters, characters.slice(0, 1)]) {
    const page = await sitePage(t, { member: true, width: 320 });
    const state = await fixture(page, { mine });
    const sent = [];
    await page.route(api + '/2/applications', route => {
      sent.push(route.request().postDataJSON());
      if (sent.length === 1) return route.fulfill({ status: 422, json: { message: 'Заявка не принята.' } });
      state.tree[1].my_applications = [{ id: 10, status: 'pending', character_id: sent[1].character_id }];
      return route.fulfill({ json: { data: state.tree[1].my_applications[0] } });
    });
    await page.goto(url());
    await raidButton(page, 'Подать заявку').click();
    const dialog = openDialog(page, 'Заявка в рейд');
    await dialog.getByText(/Заявка хранится 3 месяца со дня подачи/).waitFor();
    const send = dialog.getByRole('button', { name: 'Отправить заявку' });
    if (mine.length === 1) assert.ok(await dialog.getByRole('radio', { name: 'Искра' }).isChecked());
    else {
      assert.ok(await send.isDisabled());
      await dialog.getByRole('radio', { name: 'Север' }).check();
    }
    assert.equal(sent.length, 0);
    await send.click();
    await dialog.getByRole('alert').waitFor();
    await send.click();
    await region(page).getByText('Заявка подана').waitFor();
    assert.deepEqual(sent[1], { character_id: mine.at(-1).id });
    assert.equal(await raidButton(page, 'Подать заявку').count(), 0);
  }
});

test('parent members can be searched and a raid leader can process applications without guild-wide editing rights', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const state = await fixture(page, { mine: [{ id: 25, name: 'Маяк' }] });
  const classes = [
    { id: 7, name: 'Guardian', name_ru: 'Страж', image_thumb: '/storage/guardian-thumb.png' },
    { id: 9, name: 'Mystic', name_ru: null, image: null },
  ];
  await page.route('**/storage/guardian-thumb.png', route => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64'),
  }));
  async function checkClassIcons(row) {
    const guardian = row.getByRole('img', { name: 'Страж', exact: true });
    await guardian.locator('img[src="/storage/guardian-thumb.png"]').waitFor();
    await guardian.hover();
    await page.getByRole('tooltip', { name: 'Страж', exact: true }).waitFor();
    const mystic = row.getByRole('img', { name: 'Mystic', exact: true });
    assert.ok(await mystic.getByText('M', { exact: true }).isVisible());
    await mystic.focus();
    await page.getByRole('tooltip', { name: 'Mystic', exact: true }).waitFor();
  }
  await page.route(api + '/1/descendant-users', route => route.fulfill({ json: { data: [
    { user_id: 4, user_name: 'Лира', characters: [{ ...characters[0], game_classes: classes, tags: [], raids: [leaf] }] },
    { user_id: null, user_name: null, characters: [{ id: 32, name: 'Луна', game_classes: [], tags: [], raids: [other] }] },
  ] } }));
  await page.route(api + '/2/applications', route => route.fulfill({ json: { data: characters.map(c => ({
    id: c.id, character_id: c.id, character: { ...c, tags: [], personal_tags: [], game_classes: c.id === 12 ? classes : [] },
  })) } }));
  const decisions = [];
  await page.route(api + '/2/applications/*/*', route => {
    decisions.push(new URL(route.request().url()).pathname.split('/').slice(-2));
    return route.fulfill({ json: { data: {} } });
  });
  await page.route(api + '/2/recruitment', route => {
    Object.assign(state.tree[1], route.request().postDataJSON());
    return route.fulfill({ json: state.tree[1] });
  });
  await page.goto(url());
  await raidButton(page, root.name).click();
  const users = openDialog(page, 'Участники рейда');
  await users.getByText('Без аккаунта').waitFor();
  await checkClassIcons(users.getByRole('article').filter({ hasText: 'Искра' }));
  await users.getByRole('searchbox').fill('резерв');
  assert.ok(await users.getByText('Луна', { exact: true }).isVisible());
  assert.equal(await users.getByText('Искра').count(), 0);
  assert.equal(await users.getByRole('img').count(), 0);
  await users.getByRole('button', { name: 'Закрыть окно' }).click();
  await raidButton(page, 'Заявки · 2').click();
  const apps = openDialog(page, 'Заявки на вступление');
  await checkClassIcons(apps.getByRole('listitem').filter({ hasText: 'Искра' }));
  assert.equal(await apps.getByRole('listitem').filter({ hasText: 'Север' }).getByRole('img').count(), 0);
  await apps.getByRole('listitem').filter({ hasText: 'Искра' }).getByRole('button', { name: 'Принять' }).click();
  await apps.getByRole('listitem').filter({ hasText: 'Север' }).getByRole('button', { name: 'Отклонить' }).click();
  await apps.getByText('Новых заявок нет.').waitFor();
  assert.deepEqual(decisions, [['12', 'accept'], ['18', 'reject']]);
  await apps.getByRole('button', { name: 'Закрыть окно' }).click();
  await raidButton(page, 'Действия — Дозор').click();
  assert.equal(await page.getByRole('menuitem', { name: 'Редактировать' }).count(), 0);
  await page.getByRole('menuitem', { name: 'Закрыть набор' }).click();
  await region(page).getByText('Набор открыт').waitFor({ state: 'hidden' });
  assert.equal(state.tree[1].is_recruiting, false);
});

test('a guest signs in, a forbidden directory stays private and a failed list can be retried', async t => {
  const guest = await sitePage(t);
  await guest.goto(url());
  await guest.waitForURL(u => u.pathname === '/login');
  const page = await sitePage(t, { member: true });
  const state = await fixture(page);
  await page.route(api, route => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await page.goto(url());
  await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  await page.route(api, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  state.tree = [];
  await page.reload();
  await region(page).getByRole('alert').waitFor();
  await region(page).getByRole('button', { name: 'Повторить' }).click();
  await region(page).getByText('Рейдов пока нет.').waitFor();
});

test('desktop dragging reorders root raids and assigns a roster character to the original slot index', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  const state = await fixture(page, { rights: officers });
  state.tree = [{ ...leaf, parent_id: null }, { ...other, members_count: 1 }];
  const reordered = [];
  for (const id of [2, 3]) {
    await page.route(api + '/' + id, async route => {
      if (route.request().method() !== 'PUT') return route.fallback();
      const data = route.request().postDataJSON();
      reordered.push([id, data.parent_id, data.sort_order]);
      Object.assign(state.tree.find(raid => raid.id === id), data);
      return route.fulfill({ json: {} });
    });
  }
  await page.route(api + '/2', route => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ json: { data: { ...leaf, members: state.members } } });
  });
  await page.goto(url());
  const first = region(page).locator('[data-raid-id="2"]');
  const second = region(page).locator('[data-raid-id="3"]');
  await first.locator('.raid-drag-handle').dragTo(second, { targetPosition: { x: 50, y: 85 } });
  await page.waitForFunction(() => document.querySelector('[data-parent-id=""] > [data-raid-id]')?.getAttribute('data-raid-id') === '3');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(reordered.sort((a, b) => a[2] - b[2]), [[3, null, 0], [2, null, 1]]);

  const changes = [];
  await page.route(api + '/2/composition', route => {
    const { members } = route.request().postDataJSON();
    changes.push(members);
    state.members = members.map(member => ({ ...member, name: roster.find(p => p.character_id === member.character_id).name }));
    return route.fulfill({ json: { ...leaf, members: state.members } });
  });
  await raidButton(page, leaf.name).click();
  const dialog = openDialog(page, 'Состав рейда');
  const pool = dialog.getByRole('complementary', { name: 'Состав гильдии' });
  const firstParty = dialog.getByRole('region', { name: 'Группа 1', exact: true });
  const poolBounds = await pool.boundingBox();
  const boardBounds = await firstParty.boundingBox();
  assert.equal(boardBounds.width, 162);
  assert.ok(poolBounds.x + poolBounds.width <= boardBounds.x);
  const slot = dialog.locator('[data-slot-index="51"]');
  await dialog.getByRole('button', { name: 'Маяк', exact: true }).dragTo(slot);
  await slot.getByText('Маяк').waitFor();
  assert.equal(changes[0].find(member => member.character_id === 25).slot_index, 51);
  const occupiedView = dialog.getByRole('button', { name: 'Занятые', exact: true });
  await occupiedView.click();
  assert.equal(await dialog.locator('[data-slot-index]').count(), 5);
  await dialog.getByRole('button', { name: 'Все группы' }).click();
  const firstSlot = dialog.locator('[data-slot-index="0"] .slot-person');
  await firstSlot.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Группа 2, место 2 — Маяк');
  await page.keyboard.press('Enter');
  await dialog.getByText('Группа 2 · место 2').waitFor();
  assert.equal(changes.length, 1);
});

test('a sparse legacy composition keeps partial groups and their slot numbers for the game party size', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  const state = await fixture(page, { partySize: 6 });
  state.members = [
    { character_id: 12, name: 'Искра', slot_index: 49 },
    { character_id: 18, name: 'Север', slot_index: 999 },
  ];
  await page.goto(url());
  await raidButton(page, leaf.name).click();
  const dialog = openDialog(page, 'Состав рейда');
  const first = dialog.getByRole('region', { name: 'Группа 161', exact: true });
  const last = dialog.getByRole('region', { name: 'Группа 180', exact: true });
  await first.getByText('Искра').waitFor();
  assert.ok(await last.locator('[data-slot-index="999"]').getByText('Север').isVisible());
  assert.equal(await dialog.locator('[data-slot-index]').count(), 4);
});

test('branches meet the child card and stop at the last sibling on phone and desktop', async t => {
  for (const width of [320, 1440]) {
    const page = await sitePage(t, { width, member: true });
    const state = await fixture(page);
    state.tree.push({ ...leaf, id: 4, name: 'Разведка', sort_order: 1 });
    await page.goto(url());
    const parent = region(page).locator('[data-raid-id="1"]');
    const card = parent.locator(':scope > div').first();
    const children = parent.locator(':scope > ul > li');
    await children.last().waitFor();
    assert.equal(await children.count(), 2);
    const bounds = await card.boundingBox();
    for (const [index, child] of (await children.all()).entries()) {
      const line = await child.evaluate(node => {
        const elbow = getComputedStyle(node, '::before');
        const continuation = getComputedStyle(node, '::after');
        const rect = node.getBoundingClientRect();
        return {
          top: rect.top + parseFloat(elbow.top),
          reach: parseFloat(elbow.left) + parseFloat(elbow.width),
          anchor: parseFloat(elbow.top) + parseFloat(elbow.height),
          edge: parseFloat(elbow.borderBottomWidth),
          continues: continuation.content !== 'none',
        };
      });
      assert.equal(line.edge, 1);
      assert.ok(Math.abs(line.reach) < 1);
      assert.ok(line.anchor > 0 && line.anchor < (await child.boundingBox()).height);
      assert.equal(line.continues, index === 0);
      if (index === 0) assert.ok(Math.abs(line.top - bounds.y - bounds.height) < 1);
    }
    await raidButton(page, 'Свернуть Авангард').click();
    assert.equal(await children.count(), 0);
  }
});
