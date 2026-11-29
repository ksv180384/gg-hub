import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/bank';
const api = '**/api/v1';
const tier = { id: 3, name: 'Редкий', color: '#438677' };
const sword = {
  id: 11, name: 'Клинок рассвета', tier, guild_bank_item_tier_id: tier.id,
  description: 'Для участников рейда', quantity: 4, dkp_cost: 15, grants_count: 1,
};
const scroll = {
  id: 12, name: 'Свиток возвращения', description: null, tier: null,
  guild_bank_item_tier_id: null, quantity: null, dkp_cost: null, grants_count: 0,
};
const grant = {
  id: 41, guild_bank_item_id: sword.id, received_by_character_id: 21,
  received_by_character: { id: 21, name: 'Голас' }, granted_by_character: { id: 22, name: 'Лира' },
  granted_at: '2026-10-12T08:00:00Z', reason: 'За победу над боссом', dkp_charged: 0,
};
const add = 'dobavliat-predmety';
const remove = 'udaliat-predmety';
const give = 'peredavat-predmety-polzovateliam';

async function fixture(page, { stock = [sword, scroll], rights = [], dkp = true } = {}) {
  const responses = {
    '/guilds/8': { data: { id: 8, name: 'Северный ветер', game_id: 4 } },
    [path + '/context']: { data: { my_permission_slugs: rights, dkp_enabled: dkp, dkp_ledger_available: dkp, my_dkp_balance: 0 } },
    [path + '/items']: { data: stock },
    [path + '/tiers']: { data: [tier] },
    [path + '/items/11/grants']: { data: [grant] },
    [path + '/items/12/grants']: { data: [] },
    '/guilds/8/roster': { data: [
      { character_id: 21, name: 'Голас', is_shadow: false },
      { character_id: 23, name: 'Искра', is_shadow: true },
    ] },
  };
  for (const [suffix, json] of Object.entries(responses)) {
    await page.route(api + suffix, route => route.fulfill({ json }));
  }
}

const catalog = page => page.getByRole('region', { name: 'Предметы', exact: true });
const choose = (page, name) => catalog(page).getByRole('button', { name, exact: true });
const history = page => page.getByRole('region', { name: 'История выдач', exact: true });
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('bank shares the home shell, searches inventory and grants and preserves selection on desktop and mobile', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    const long = { ...scroll, id: 19, name: 'Осколок'.repeat(18), description: 'А'.repeat(160) };
    await fixture(page, { stock: [sword, scroll, long] });
    await page.route(api + '/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, guild_ids: [8],
    } }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const list = catalog(page);
    await list.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await menu.getByRole('link', { name: 'Хранилище гильдии' }).getAttribute('href'), path);
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    const summary = page.getByLabel('Сводка хранилища');
    assert.deepEqual(await summary.locator('dd').allTextContents(), ['3', '∞Без ограничений', '1', '0']);
    assert.equal(await page.getByRole('link', { name: 'История ДКП' }).getAttribute('href'), path + '/dkp-history');
    assert.ok(await noOverflow(page));
    const search = list.getByRole('searchbox');
    await search.fill(' неизвестно ');
    await list.getByText('Предметы не найдены.').waitFor();
    await list.getByRole('button', { name: 'Сбросить поиск' }).click();
    await choose(page, long.name).click();
    await page.getByRole('heading', { name: long.name, exact: true }).waitFor();
    assert.ok(await noOverflow(page));
    assert.ok(await list.isHidden());
    await page.getByRole('button', { name: 'К предметам' }).click();
    await search.fill(' КЛИНОК ');
    const selected = choose(page, sword.name);
    await selected.focus();
    await page.keyboard.press('Enter');
    await history(page).getByText(grant.reason).waitFor();
    assert.ok(await history(page).getByText('0 ДКП', { exact: true }).isVisible());
    assert.equal(await page.getByRole('button', { name: 'Выдать', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Действия с предметом', exact: false }).count(), 0);
    const filter = history(page).getByRole('searchbox');
    for (const term of ['голас', 'ЛИРА', '21']) {
      await filter.fill(term);
      assert.ok(await history(page).getByText(grant.reason).isVisible());
    }
    await filter.fill('Другой');
    await history(page).getByText('Выдачи не найдены.').waitFor();
    await history(page).getByRole('button', { name: 'Сбросить поиск' }).click();
    assert.ok(await list.isHidden());
    await page.getByRole('button', { name: 'К предметам' }).click();
    assert.ok(await selected.evaluate(el => el === document.activeElement));
    assert.equal(await search.inputValue(), ' КЛИНОК ');
  }
});

test('switching items ignores outdated grants and failed reads can be retried', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  await fixture(page, { dkp: false });
  const delayed = Promise.withResolvers();
  await page.route(api + path + '/items/11/grants', async route => {
    await delayed.promise;
    await route.fulfill({ json: { data: [grant] } });
  });
  await page.route(api + path + '/items/12/grants', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  const firstRead = page.waitForRequest(api + path + '/items/11/grants');
  await choose(page, sword.name).click();
  await firstRead;
  await page.getByRole('button', { name: 'К предметам' }).click();
  try {
    await choose(page, scroll.name).click();
    await history(page).getByRole('alert').waitFor();
  } finally {
    const oldFinished = page.waitForResponse(api + path + '/items/11/grants');
    delayed.resolve();
    await oldFinished;
  }
  await history(page).getByRole('button', { name: 'Повторить' }).click();
  await history(page).getByText('По этому предмету пока нет выдач.').waitFor();
  assert.equal(await history(page).getByText(grant.reason).count(), 0);
  assert.equal(await page.getByText('Мои ДКП').count(), 0);
  assert.equal(await page.getByText('Стоимость ДКП').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'История ДКП' }).count(), 0);
});

test('warehouse access, request errors and the empty inventory have distinct states', async t => {
  const guest = await sitePage(t);
  let privateReads = 0;
  guest.on('request', req => { if (req.url().includes('/api/v1' + path)) privateReads++; });
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(new URL(guest.url()).searchParams.get('redirect'), path);
  assert.equal(privateReads, 0);

  const page = await sitePage(t, { member: true });
  await fixture(page, { stock: [], dkp: false });
  await page.route(api + path + '/items', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  await page.getByText('Не удалось загрузить хранилище.', { exact: true }).waitFor();
  for (const status of [403, 404]) {
    await page.route(api + path + '/context', route => route.fulfill({ status, json: {} }), { times: 1 });
    const attempt = page.waitForResponse(api + path + '/context');
    await page.getByRole('button', { name: 'Повторить' }).click();
    await attempt;
    await page.getByText('Нет доступа к хранилищу гильдии.').waitFor();
    assert.equal(await catalog(page).count(), 0);
    assert.equal(await page.getByLabel('Сводка хранилища').count(), 0);
  }
  await page.getByRole('button', { name: 'Повторить' }).click();
  await catalog(page).getByText('В хранилище пока нет предметов.').waitFor();
  assert.equal(await history(page).count(), 0);
  assert.equal(await catalog(page).getByRole('button', { name: 'Добавить' }).count(), 0);
});

test('stock managers can create, edit and restock items and cannot delete items with active grants', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  await fixture(page, { rights: [add, remove] });
  await page.goto(origin + path);
  const list = catalog(page);
  await list.getByRole('button', { name: 'Тиры', exact: true }).click();
  const tiers = page.getByRole('dialog', { name: 'Тиры предметов' });
  await tiers.getByText(tier.name, { exact: true }).waitFor();
  assert.ok(await tiers.getByRole('button', { name: /Нельзя удалить/ }).isDisabled());
  await tiers.getByRole('button', { name: 'Закрыть' }).first().click();
  await tiers.waitFor({ state: 'hidden' });

  const actions = name => list.getByRole('button', { name: 'Действия с предметом «' + name + '»' });
  await actions(sword.name).click();
  assert.ok(await page.getByRole('menuitem', { name: 'Удалить' }).isDisabled());
  await page.getByRole('menuitem', { name: 'Редактировать' }).click();
  const edit = page.getByRole('dialog', { name: 'Редактирование предмета' });
  assert.equal(await edit.getByLabel('Название *').inputValue(), sword.name);
  await edit.getByRole('button', { name: 'Отмена' }).click();
  await edit.waitFor({ state: 'hidden' });
  await actions(scroll.name).click();
  await page.getByRole('menuitem', { name: 'Пополнить остаток' }).click();
  const restock = page.getByRole('dialog', { name: 'Добавить предметы на склад' });
  await restock.getByLabel('Количество *').fill('1000000001');
  await restock.getByRole('button', { name: 'Добавить' }).click();
  await restock.getByText(/Итоговый остаток не может превышать/).waitFor();
  await restock.getByLabel('Количество *').fill('2');
  await page.route(api + path + '/items/12', route => route.fulfill({ json: { data: { ...scroll, quantity: 2 } } }));
  const update = page.waitForRequest(api + path + '/items/12');
  await restock.getByRole('button', { name: 'Добавить' }).click();
  assert.deepEqual((await update).postDataJSON(), { quantity: 2 });
  await restock.waitFor({ state: 'hidden' });
  await choose(page, scroll.name).getByText('Остаток 2').waitFor();
  assert.deepEqual(await page.getByLabel('Сводка хранилища').locator('dd').allTextContents(), ['2', '6', '1', '0']);

  await list.getByRole('button', { name: 'Добавить' }).click();
  const create = page.getByRole('dialog', { name: 'Новый предмет' });
  await create.getByRole('button', { name: 'Сохранить' }).click();
  await create.getByText('Введите название предмета.').waitFor();
  await create.getByLabel('Название *').fill('Амулет');
  await create.getByLabel('Количество').fill('-1');
  await create.getByRole('button', { name: 'Сохранить' }).click();
  await create.getByText(/Количество должно быть целым/).waitFor();
  await create.getByLabel('Количество').fill('0');
  await create.getByLabel('Тир', { exact: true }).click();
  await page.getByRole('option', { name: tier.name }).click();
  const amulet = { ...sword, id: 14, name: 'Амулет', quantity: 0, dkp_cost: null, grants_count: 0 };
  await page.route(api + path + '/items', route => route.fulfill({ json: { data: amulet } }));
  const posted = page.waitForRequest(api + path + '/items');
  await create.getByRole('button', { name: 'Сохранить' }).click();
  assert.deepEqual((await posted).postDataJSON(), {
    name: amulet.name, description: null, quantity: 0, dkp_cost: null, guild_bank_item_tier_id: tier.id,
  });
  await create.waitFor({ state: 'hidden' });
  assert.deepEqual(await list.getByRole('listitem').locator('button[aria-pressed]').evaluateAll(buttons =>
    buttons.map(button => document.getElementById(button.getAttribute('aria-labelledby')).textContent)), [amulet.name, sword.name, scroll.name]);
  assert.equal(await choose(page, amulet.name).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Выдать', exact: true }).count(), 0);
  await actions(amulet.name).click();
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  const dialog = page.getByRole('dialog', { name: /Удалить предмет/ });
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await choose(page, amulet.name).count(), 0);
  assert.equal(await choose(page, sword.name).getAttribute('aria-pressed'), 'true');
});

test('a member with grant permission can issue and return a batch on a phone', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  await fixture(page, { rights: [give], stock: [sword, { ...scroll, quantity: 0 }] });
  const issued = { ...grant, id: 52, received_by_character_id: 23, received_by_character: { id: 23, name: 'Искра' }, reason: 'За рейд', quantity: 3, dkp_charged: 45 };
  const payloads = [];
  await page.route(api + path + '/grants', route => {
    const body = route.request().postDataJSON();
    payloads.push(body);
    return body.confirm_negative_balance
      ? route.fulfill({ json: { data: issued } })
      : route.fulfill({ status: 422, json: {
        message: 'Недостаточно ДКП', data: { requires_confirmation: true, balance: 4, charged: 45, balance_after: -41 },
      } });
  });
  await page.route(api + path + '/grants/52', route => route.fulfill({ json: { data: { id: 52 } } }));
  await page.goto(origin + path);
  assert.equal(await catalog(page).getByRole('button', { name: 'Добавить' }).count(), 0);
  await choose(page, scroll.name).click();
  assert.ok(await page.getByRole('button', { name: 'Выдать', exact: true }).isDisabled());
  await page.getByRole('button', { name: 'К предметам' }).click();
  await choose(page, sword.name).click();
  await page.getByRole('button', { name: 'Выдать', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Выдать предмет' });
  await form.getByRole('button', { name: 'Выдать', exact: true }).click();
  await form.getByText('Укажите персонажа, который получил предмет.').waitFor();
  await form.getByLabel('Персонаж *').click();
  await page.getByPlaceholder('Поиск по имени').fill('Иск');
  await page.getByRole('button', { name: 'Искра · Без аккаунта' }).click();
  const quantity = form.getByLabel('Количество *');
  assert.equal(await quantity.inputValue(), '1');
  for (const value of ['0', '1.5', '5']) {
    await quantity.fill(value);
    await form.getByRole('button', { name: 'Выдать', exact: true }).click();
    await form.getByRole('alert').getByText(value === '5' ? /На складе доступно 4 шт/ : /Укажите целое количество/).waitFor();
  }
  assert.equal(payloads.length, 0);
  await quantity.fill('3');
  await form.getByText('45 ДКП', { exact: true }).waitFor();
  await form.getByLabel('За что').fill('За рейд');
  await form.getByRole('button', { name: 'Выдать', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Недостаточно ДКП' });
  await confirm.getByText('-41', { exact: true }).waitFor();
  await confirm.getByRole('button', { name: 'Выдать' }).click();
  await form.waitFor({ state: 'hidden' });
  const expected = { guild_bank_item_id: 11, received_by_character_id: 23, quantity: 3, reason: 'За рейд' };
  assert.deepEqual(payloads, [
    { ...expected, confirm_negative_balance: false }, { ...expected, confirm_negative_balance: true },
  ]);
  const record = history(page).getByRole('listitem').filter({ hasText: 'Искра' });
  await record.getByText('−45 ДКП').waitFor();
  assert.ok(await record.getByText('3 шт.').isVisible());
  const detail = page.getByRole('region', { name: sword.name, exact: true });
  const stat = name => detail.locator('dl div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
  assert.equal(await stat('Остаток').textContent(), '1');
  assert.equal(await stat('Выдано за 3 месяца').textContent(), '4');
  assert.ok(await record.getByText('За рейд', { exact: true }).isVisible());
  await record.getByRole('button', { name: 'Вернуть предмет — Искра' }).click();
  const revoke = page.getByRole('dialog', { name: 'Отменить выдачу' });
  await revoke.getByText('В хранилище вернётся 3 шт.').waitFor();
  await revoke.getByRole('button', { name: 'Отмена', exact: true }).click();
  await revoke.waitFor({ state: 'hidden' });
  assert.ok(await record.isVisible());
  await record.getByRole('button', { name: 'Вернуть предмет — Искра' }).click();
  await revoke.getByRole('button', { name: 'Отменить выдачу', exact: true }).click();
  await revoke.waitFor({ state: 'hidden' });
  assert.equal(await record.count(), 0);
  await detail.getByRole('button', { name: 'Выдать', exact: true }).click();
  assert.equal(await quantity.inputValue(), '1');
  await form.getByRole('button', { name: 'Отмена' }).click();
  await form.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'К предметам' }).click();
  assert.ok(await choose(page, sword.name).getByText('Остаток 4').isVisible());
});

test('switching guilds keeps inventory and management permissions with the current guild', async t => {
  const page = await sitePage(t, { width: 1440, member: true });
  const second = { id: 9, name: 'Южный ветер', game_id: 4 };
  const firstInventory = Promise.withResolvers();
  await fixture(page, { rights: [add, remove, give] });
  await page.route(api + '/user/guilds?*', route => route.fulfill({ json: { data: [
    { id: 8, name: 'Северный ветер', game_id: 4 }, second,
  ] } }));
  await page.route(api + path + '/items', async route => {
    await firstInventory.promise;
    await route.fulfill({ json: { data: [sword] } });
  });
  await page.route(api + '/guilds/9', route => route.fulfill({ json: { data: second } }));
  await page.route(api + '/guilds/9/bank/context', route => route.fulfill({ json: { data: { my_permission_slugs: [], dkp_enabled: false } } }));
  await page.route(api + '/guilds/9/bank/items', route => route.fulfill({ json: { data: [scroll] } }));
  const started = page.waitForRequest(api + path + '/items');
  await page.goto(origin + path);
  await started;
  try {
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    await sidebar.getByRole('button', { name: second.name }).click();
    await sidebar.locator('a[href="/guilds/9/bank"]').click();
    await page.waitForURL('**/guilds/9/bank');
    await choose(page, scroll.name).waitFor();
  } finally {
    const finished = page.waitForResponse(api + path + '/items');
    firstInventory.resolve();
    await finished;
  }
  assert.equal(await choose(page, sword.name).count(), 0);
  assert.equal(await catalog(page).getByRole('button', { name: 'Добавить' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Выдать', exact: true }).count(), 0);
  assert.equal(await page.getByRole('link', { name: 'История ДКП' }).count(), 0);
});

test('tier cards open a full-width, searchable history paginated after filtering', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  const grants = Array.from({ length: 23 }, (_, i) => ({
    ...grant,
    id: 100 + i,
    received_by_character: { id: 100 + i, name: 'Получатель ' + (i + 1) },
    received_by_character_id: 100 + i,
  }));
  await fixture(page, { stock: [{ ...sword, grants_count: grants.length }, scroll] });
  await page.route(api + path + '/items/11/grants', route => route.fulfill({ json: { data: grants } }));
  const grantReads = [];
  page.on('request', request => {
    if (request.url().endsWith('/items/11/grants')) grantReads.push(request.url());
  });
  await page.goto(origin + path);
  const card = choose(page, sword.name);
  await card.waitFor();
  assert.equal(grantReads.length, 0);
  const catalogWidth = (await catalog(page).boundingBox()).width;
  const surface = node => node.evaluate(el => {
    const style = getComputedStyle(el);
    return {
      gradient: style.backgroundImage,
      tier: style.getPropertyValue('--tier-color').trim(),
      top: style.borderTopWidth,
      side: style.borderLeftWidth,
    };
  });
  const cardSurface = await surface(card.locator('..'));
  assert.match(cardSurface.gradient, /linear-gradient/);
  assert.equal(cardSurface.tier, tier.color);
  assert.equal(cardSurface.top, cardSurface.side);
  assert.notEqual(cardSurface.gradient, (await surface(choose(page, scroll.name).locator('..'))).gradient);
  assert.ok(await card.getByText(tier.name).isVisible());
  assert.ok(await choose(page, scroll.name).getByText('Без тира').isVisible());
  await card.click();
  const headerSurface = await surface(page.getByRole('heading', { name: sword.name }).locator('xpath=ancestor::header[1]'));
  assert.equal(headerSurface.gradient, cardSurface.gradient);
  assert.equal(headerSurface.top, '0px');
  const section = history(page);
  const rows = section.getByRole('listitem');
  const next = section.getByRole('button', { name: 'Далее' });
  await rows.first().waitFor();
  assert.ok((await section.boundingBox()).width >= catalogWidth - 2);
  assert.equal(await rows.count(), 10);
  assert.ok(await section.getByRole('button', { name: 'Назад' }).isDisabled());
  await next.click();
  await rows.first().getByText('Получатель 11').waitFor();
  await next.click();
  assert.ok(await next.isDisabled());
  assert.equal(await rows.count(), 3);
  await section.getByRole('searchbox').fill('Получатель 1');
  await section.getByRole('status').getByText('Страница 1 из 2').waitFor();
  await next.click();
  assert.equal(await rows.count(), 1);
  await rows.first().getByText('Получатель 19').waitFor();
  await section.getByRole('searchbox').fill('');
  await rows.first().getByText('Получатель 1', { exact: true }).waitFor();
});

test('tier and name filters work together and survive visiting an item', async t => {
  const rareScroll = { ...sword, id: 15, name: 'Свиток защиты' };
  const epic = { ...sword, id: 16, name: 'Клинок ночи', tier: { id: 7, name: 'Эпический', color: '#aa65ff' }, guild_bank_item_tier_id: 7 };
  for (const width of [390, 1440]) {
    const page = await sitePage(t, { member: true, width });
    await fixture(page, { stock: [sword, scroll, rareScroll, epic] });
    await page.goto(origin + path);
    const list = catalog(page);
    const search = list.getByRole('searchbox');
    const filter = list.getByLabel('Фильтр по тиру');
    const select = async label => {
      await filter.click();
      await page.getByRole('option', { name: label, exact: true }).click();
    };
    await select(tier.name);
    assert.equal(await list.getByRole('listitem').count(), 2);
    await search.fill('КЛИНОК');
    assert.equal(await list.getByRole('listitem').count(), 1);
    await choose(page, sword.name).click();
    await page.getByRole('button', { name: 'К предметам' }).click();
    assert.equal(await search.inputValue(), 'КЛИНОК');
    assert.ok(await filter.getByText(tier.name).isVisible());
    await select('Без тира');
    await list.getByText('Предметы не найдены.').waitFor();
    await search.fill('');
    assert.equal(await list.getByRole('listitem').count(), 1);
    assert.ok(await choose(page, scroll.name).isVisible());
    await select('Эпический');
    assert.ok(await choose(page, epic.name).isVisible());
    await search.fill('Свиток');
    await list.getByRole('button', { name: 'Сбросить фильтры' }).click();
    assert.equal(await search.inputValue(), '');
    assert.equal(await list.getByRole('listitem').count(), 4);
    assert.ok(await noOverflow(page));
  }
});
