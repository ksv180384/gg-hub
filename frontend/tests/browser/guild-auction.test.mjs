import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/auction';
const api = '**/api/v1' + path;
const item = {
  id: 3, name: 'Клинок рассвета', quantity: 4, dkp_cost: 15,
  tier: { id: 2, name: 'Эпический', color: '#9271b7' },
};
const scroll = { id: 7, name: 'Свиток возвращения', quantity: null, dkp_cost: 0, tier: null };
const characters = [{ id: 12, name: 'Искра' }, { id: 18, name: 'Север' }];
const permissions = ['dobavliat-predmety-na-aukcion', 'zakryvat-aukcion'];
const bids = Array.from({ length: 7 }, (_, index) => ({
  id: 30 + index, lot_id: 41, user_id: 7, character_id: 12,
  character_name: 'Искра', user_name: 'Лира', amount: 20 + index,
  created_at: new Date(Date.UTC(2026, 9, 2, 12, index)).toISOString(),
}));
function lot(overrides = {}) {
  return {
    id: 41, status: 'active', item, guild_bank_item_id: item.id, quantity: 2,
    start_price: 15, current_bid_amount: 26, current_bid_character_name: 'Искра',
    ends_at: new Date(Date.now() + 2 * 3600000).toISOString(), closed_at: null, bids,
    ...overrides,
  };
}
const card = (page, name = item.name) => page.getByRole('article', { name, exact: true });
const activeRegion = page => page.getByRole('region', { name: 'Аукцион', exact: true });

async function fixture(page, { rights = [], lots = [lot()], enabled = true } = {}) {
  const state = {
    lots,
    context: {
      my_permission_slugs: rights, dkp_enabled: enabled, my_dkp_balance: 90,
      auction_bids_count: 7, closed_lots_count: 2, my_characters: characters,
    },
  };
  await page.route('**/api/v1/user/guilds*', route => route.fulfill({
    json: { data: [{ id: 8, name: 'Северный ветер', dkp_enabled: enabled, can_access_roles: false }] },
  }));
  await page.route(api + '/context', route => route.fulfill({ json: { data: state.context } }));
  await page.route(api + '/lots', route => route.fulfill({ json: { data: state.lots } }));
  await page.route('**/api/v1/guilds/8/bank/items', route => route.fulfill({ json: { data: [item, scroll] } }));
  return state;
}

test('auction matches the home shell and shows tier, prices and expandable bids on a keyboard and phone', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    const longName = 'Осколок'.repeat(18);
    await fixture(page, { lots: [lot(), lot({
      id: 42, item: { ...scroll, name: longName }, bids: [], current_bid_amount: null, current_bid_character_name: null,
    })] });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Лира', email: 'member@example.test', guild_ids: [8], theme_preference: theme,
    } }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const first = card(page);
    await first.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      const auctionLink = sidebar.getByRole('link', { name: 'Аукцион', exact: true });
      await auctionLink.waitFor();
      assert.equal(await auctionLink.getAttribute('href'), path);
    }
    assert.deepEqual(await page.getByLabel('Сводка аукциона').locator('dd').allTextContents(), ['2', '7', '2', '90']);
    for (const value of ['Эпический', '2 шт.', '15 ДКП', '26 ДКП']) {
      assert.ok(await first.getByText(value, { exact: true }).isVisible());
    }
    assert.equal(await first.getByRole('link', { name: item.name }).getAttribute('href'), path + '/lots/41');
    assert.equal(await activeRegion(page).getByRole('button', { name: 'Добавить лот' }).count(), 0);
    assert.equal(await first.getByRole('button', { name: 'Закрыть лот' }).count(), 0);
    const toggle = first.getByRole('button', { name: 'Ставки (7)' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    const history = first.getByRole('region', { name: 'История ставок — ' + item.name });
    assert.equal(await history.getByRole('listitem').count(), 5);
    const top = history.getByRole('listitem').first();
    assert.ok(await top.getByText('26 ДКП').isVisible());
    assert.equal(await top.getByRole('link', { name: 'Искра' }).getAttribute('href'), '/guilds/8/roster/12');
    await history.getByRole('button', { name: 'Показать ещё ставки' }).click();
    assert.equal(await history.getByRole('listitem').count(), 7);
    await card(page, longName).getByRole('button', { name: 'Ставки (0)' }).click();
    assert.ok(await history.isHidden());
    assert.ok(await card(page, longName).getByText('По этому лоту ставок пока нет.').isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('bidding validates the latest minimum and character and preserves a rejected bid for retry', async t => {
  const page = await sitePage(t, { width: 390, member: true });
  const state = await fixture(page);
  const payloads = [];
  await page.route(api + '/lots/41/bid', route => {
    const body = route.request().postDataJSON();
    payloads.push(body);
    if (payloads.length === 1) {
      return route.fulfill({ status: 422, json: { message: 'Недостаточно свободных ДКП для этой ставки.' } });
    }
    const updated = lot({
      current_bid_amount: body.amount, current_bid_character_name: 'Север',
      bids: [...bids, { ...bids[0], id: 90, character_id: 18, character_name: 'Север', amount: body.amount, created_at: new Date().toISOString() }],
    });
    state.lots = [updated];
    return route.fulfill({ json: { data: updated } });
  });
  await page.goto(origin + path);
  await card(page).getByRole('button', { name: 'Сделать ставку' }).click();
  const dialog = page.getByRole('dialog', { name: 'Сделать ставку' });
  const amount = dialog.getByLabel('Ставка ДКП');
  const submit = dialog.getByRole('button', { name: 'Сделать ставку' });
  assert.equal(await amount.inputValue(), '27');
  await amount.fill('26');
  await submit.click();
  await dialog.getByText(/Минимальная ставка — 27/).waitFor();
  await amount.fill('35');
  await submit.click();
  await dialog.getByText(/Выберите персонажа, от имени/).waitFor();
  assert.equal(payloads.length, 0);
  await dialog.getByLabel('Персонаж', { exact: true }).click();
  await page.getByRole('option', { name: 'Север' }).click();
  await submit.click();
  await dialog.getByRole('alert').getByText(/Недостаточно свободных/).waitFor();
  await amount.fill('29');
  await submit.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(payloads, [{ amount: 35, character_id: 18 }, { amount: 29, character_id: 18 }]);
  await card(page).getByText('29 ДКП', { exact: true }).waitFor();
  assert.ok(await card(page).getByRole('button', { name: 'Ставки (8)' }).isVisible());
  assert.deepEqual(await page.getByLabel('Сводка аукциона').locator('dd').allTextContents(), ['1', '8', '2', '90']);
});

test('officers create multiple lots with real stock and confirm or cancel closure', async t => {
  const page = await sitePage(t, { member: true });
  const state = await fixture(page, { rights: permissions, lots: [] });
  let created;
  await page.route(api + '/lots', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { data: state.lots } });
    created = route.request().postDataJSON();
    state.lots = created.lots.map((entry, index) => lot({
      id: 81 + index, item: index === 0 ? item : scroll, quantity: entry.quantity,
      start_price: entry.start_price ?? 15, current_bid_amount: null, current_bid_character_name: null, bids: [],
    }));
    return route.fulfill({ status: 201, json: { data: state.lots } });
  });
  let closes = 0;
  await page.route(api + '/lots/81/close', route => {
    closes++;
    if (closes === 1) return route.fulfill({ status: 503, json: { message: 'Попробуйте ещё раз.' } });
    const closed = { ...state.lots[0], status: 'closed' };
    state.lots = state.lots.slice(1);
    state.context.closed_lots_count++;
    return route.fulfill({ json: { data: closed } });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Добавить лот' }).click();
  const form = page.getByRole('dialog', { name: 'Добавить лоты' });
  await form.getByText(/3 месяца после закрытия или отмены лота/).waitFor();
  const submit = form.getByRole('button', { name: 'Выставить', exact: true });
  await submit.click();
  await form.getByText('Выберите предмет для каждого лота.').waitFor();
  const row = n => form.getByRole('group', { name: 'Лот ' + n, exact: true });
  const selectItem = async (n, name) => {
    await row(n).getByLabel('Предмет', { exact: true }).click();
    await page.getByPlaceholder('Поиск по предметам').fill(name);
    await page.getByRole('button', { name, exact: true }).click();
  };
  await selectItem(1, item.name);
  await row(1).getByLabel('Количество').fill('4');
  await form.getByRole('button', { name: 'Ещё лот' }).click();
  await selectItem(2, item.name);
  await submit.click();
  await form.getByText(/На складе недостаточно/).waitFor();
  assert.equal(created, undefined);
  await selectItem(2, scroll.name);
  await row(2).getByLabel('Цена старта, ДКП').fill('7');
  await submit.click();
  await form.waitFor({ state: 'hidden' });
  assert.deepEqual(created.lots, [
    { guild_bank_item_id: item.id, quantity: 4, start_price: null },
    { guild_bank_item_id: scroll.id, quantity: 1, start_price: 7 },
  ]);
  assert.ok(Date.parse(created.ends_at) > Date.now());
  await card(page).getByRole('button', { name: 'Закрыть лот' }).click();
  const confirm = page.getByRole('dialog', { name: 'Закрыть лот?' });
  await confirm.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(closes, 0);
  await card(page).getByRole('button', { name: 'Закрыть лот' }).click();
  await confirm.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await confirm.getByRole('alert').waitFor();
  await confirm.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await confirm.waitFor({ state: 'hidden' });
  await card(page, scroll.name).waitFor();
  assert.equal(await card(page).count(), 0);
  assert.equal(closes, 2);
});

test('the archive retains date filters for pagination, sorts and never exposes bidding actions', async t => {
  const page = await sitePage(t, { width: 390, member: true });
  await fixture(page, { rights: permissions });
  const queries = [];
  await page.route(api + '/history?*', route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const number = Number(query.get('page'));
    const record = lot({
      id: 80 + number, status: 'closed', closed_at: '2026-10-01T09:00:00Z',
      item: { ...item, name: 'Закрытый лот ' + number },
    });
    return route.fulfill({ json: { data: [record], meta: { current_page: number, last_page: 2, per_page: 1, total: 2 } } });
  });
  await page.goto(origin + path);
  await activeRegion(page).getByRole('link', { name: 'История аукциона' }).click();
  const archive = page.getByRole('region', { name: 'История аукциона', exact: true });
  await card(page, 'Закрытый лот 1').waitFor();
  assert.equal(queries[0].get('sort'), 'desc');
  await archive.getByLabel('По дате закрытия').click();
  await page.getByRole('option', { name: 'Сначала старые' }).click();
  await archive.getByRole('button', { name: 'Выберите период' }).click();
  const grid = page.getByRole('grid');
  await grid.getByText('12', { exact: true }).click();
  const dated = page.waitForRequest(request => new URL(request.url()).searchParams.has('date_to'));
  await grid.getByText('14', { exact: true }).click();
  const range = new URL((await dated).url()).searchParams;
  await page.keyboard.press('Escape');
  await archive.getByRole('button', { name: 'Следующая страница' }).click();
  await card(page, 'Закрытый лот 2').waitFor();
  assert.equal(queries.at(-1).get('sort'), 'asc');
  assert.equal(queries.at(-1).get('date_from'), range.get('date_from'));
  assert.equal(queries.at(-1).get('date_to'), range.get('date_to'));
  assert.equal(queries.at(-1).get('page'), '2');
  assert.ok(await archive.getByRole('button', { name: 'Следующая страница' }).isDisabled());
  for (const action of ['Сделать ставку', 'Закрыть лот', 'Добавить лот']) {
    assert.equal(await archive.getByRole('button', { name: action }).count(), 0);
  }
  await archive.getByRole('link', { name: 'К аукциону' }).click();
  await card(page).waitFor();
});

test('guest, inaccessible, disabled and empty auctions keep their distinct states and transient errors can be retried', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  const page = await sitePage(t, { member: true });
  const state = await fixture(page, { enabled: false, lots: [] });
  await page.route(api + '/context', route => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await page.goto(origin + path);
  await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  await page.reload();
  await page.getByText('Система ДКП отключена в этой гильдии.').waitFor();
  assert.equal(await page.getByLabel('Сводка аукциона').count(), 0);
  state.context.dkp_enabled = true;
  await page.route(api + '/lots', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.reload();
  await activeRegion(page).getByRole('alert').waitFor();
  await activeRegion(page).getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('На аукционе пока нет активных лотов.').waitFor();
});

test('an expired lot leaves the active list and its open bid dialog closes', async t => {
  const page = await sitePage(t, { member: true });
  const start = new Date('2026-11-29T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  const state = await fixture(page, { lots: [lot({ ends_at: '2026-11-29T12:00:04Z' })] });
  await page.goto(origin + path);
  await card(page).getByRole('button', { name: 'Сделать ставку' }).click();
  const dialog = page.getByRole('dialog', { name: 'Сделать ставку' });
  await dialog.waitFor();
  state.lots = [];
  state.context.closed_lots_count++;
  await page.clock.fastForward(5000);
  await page.getByText('На аукционе пока нет активных лотов.').waitFor();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.getByLabel('Сводка аукциона').locator('dd').allTextContents(), ['0', '7', '3', '90']);
});

async function detailFixture(page, record, options = {}) {
  const state = await fixture(page, { ...options, lots: [record] });
  await page.route(api + '/lots/' + record.id, route => route.fulfill({ json: { data: state.lots[0] } }));
  return state;
}

const detailPath = path + '/lots/41';
const detailRegion = page => page.getByRole('region', { name: 'Лот аукциона', exact: true });

test('opening an item leads to its responsive detail page with the home header, menu and full bid history', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    const name = width === 320 ? 'Осколок'.repeat(16) : item.name;
    const moreBids = Array.from({ length: 5 }, (_, index) => ({
      ...bids.at(-1), id: 70 + index, amount: 27 + index, character_name: 'Север', character_id: 18,
    }));
    await detailFixture(page, lot({
      item: { ...item, name, description: 'Награда за осаду.' },
      current_bid_amount: 31,
      current_bid_character_name: 'Север',
      current_bid_character_id: 18,
      created_by_character_id: 12,
      created_by_character_name: 'Искра',
      created_at: '2026-10-02T10:00:00Z',
      bids: [...bids, ...moreBids],
    }));
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Лира', email: 'member@example.test', guild_ids: [8], theme_preference: theme,
    } }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const homeHeader = await appearance(header);
    const homeSidebar = width >= 768 ? await appearance(sidebar) : null;

    await page.goto(origin + path);
    await card(page, name).getByRole('link', { name }).click();
    await page.waitForURL(origin + detailPath);
    const detail = detailRegion(page);
    await detail.getByRole('heading', { level: 1, name }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.ok(await sidebar.getByRole('link', { name: 'Аукцион', exact: true }).isVisible());
    }
    for (const value of ['Идут торги', 'Эпический', '2 шт.', 'Награда за осаду.']) {
      assert.ok(await detail.getByText(value, { exact: true }).isVisible());
    }
    assert.equal(await detail.getByRole('link', { name: 'К аукциону' }).getAttribute('href'), path);
    assert.equal(await detail.getByRole('button', { name: 'Закрыть лот' }).count(), 0);
    const details = detail.getByRole('region', { name: 'Сведения о лоте' });
    assert.equal(await details.getByRole('link', { name: 'Искра' }).getAttribute('href'), '/guilds/8/roster/12');
    const history = detail.getByRole('region', { name: 'История ставок' });
    const rows = history.getByRole('listitem');
    assert.equal(await rows.count(), 10);
    assert.ok(await rows.first().getByText('31 ДКП').isVisible());
    assert.equal(await rows.first().getByRole('link', { name: 'Север' }).getAttribute('href'), '/guilds/8/roster/18');
    await history.getByRole('button', { name: 'Показать ещё ставки' }).click();
    assert.equal(await rows.count(), 12);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('a member can bid from the lot and the new bid, leader and history appear immediately', async t => {
  const page = await sitePage(t, { member: true });
  const state = await detailFixture(page, lot());
  state.context.my_characters = [characters[1]];
  const payloads = [];
  await page.route(api + '/lots/41/bid', route => {
    const payload = route.request().postDataJSON();
    payloads.push(payload);
    state.lots[0] = lot({
      current_bid_amount: payload.amount,
      current_bid_character_name: 'Север',
      current_bid_character_id: 18,
      bids: [...bids, {
        ...bids[0], id: 93, character_id: 18, character_name: 'Север', amount: payload.amount,
        created_at: new Date().toISOString(),
      }],
    });
    return route.fulfill({ json: { data: state.lots[0] } });
  });
  await page.goto(origin + detailPath);
  const detail = detailRegion(page);
  await detail.getByRole('button', { name: 'Сделать ставку' }).click();
  const dialog = page.getByRole('dialog', { name: 'Сделать ставку' });
  const field = dialog.getByLabel('Ставка ДКП');
  const submit = dialog.getByRole('button', { name: 'Сделать ставку' });
  assert.equal(await field.inputValue(), '27');
  await field.fill('26');
  await submit.click();
  await dialog.getByRole('alert').getByText(/Минимальная ставка/).waitFor();
  assert.equal(payloads.length, 0);
  await field.fill('29');
  await submit.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(payloads, [{ amount: 29, character_id: 18 }]);
  const history = detail.getByRole('region', { name: 'История ставок' });
  await history.getByRole('listitem').first().getByText('29 ДКП').waitFor();
  assert.equal(await history.getByRole('listitem').count(), 8);
  assert.equal(await detail.locator('dd').getByRole('link', { name: 'Север' }).getAttribute('href'), '/guilds/8/roster/18');
});

test('an officer confirms a close and sees the actual recipient, charge and closing character', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const state = await detailFixture(page, lot(), { rights: permissions });
  let attempts = 0;
  await page.route(api + '/lots/41/close', route => {
    if (++attempts === 1) return route.fulfill({ status: 422, json: { message: 'Не удалось выдать предмет.' } });
    state.lots[0] = lot({
      status: 'closed', closed_at: '2026-10-02T14:00:00Z',
      winner_user_name: 'Лира', closed_by_character_id: 18, closed_by_character_name: 'Север',
      grant: {
        id: 77, received_by_character_id: 12, received_by_character_name: 'Искра',
        quantity: 2, dkp_charged: 26, granted_at: '2026-10-02T14:00:00Z',
      },
    });
    return route.fulfill({ json: { data: state.lots[0] } });
  });
  await page.goto(origin + detailPath);
  const detail = detailRegion(page);
  const close = detail.getByRole('button', { name: 'Закрыть лот' });
  const dialog = page.getByRole('dialog', { name: 'Закрыть лот?' });
  await close.click();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(attempts, 0);
  await close.click();
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await dialog.getByRole('alert').getByText('Не удалось выдать предмет.').waitFor();
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  const grant = detail.getByRole('region', { name: 'Выдача из хранилища' });
  await grant.waitFor();
  const grantBox = await grant.boundingBox();
  const historyBox = await detail.getByRole('region', { name: 'История ставок' }).boundingBox();
  assert.ok(grantBox.y + grantBox.height <= historyBox.y);
  assert.ok(await grant.getByText(/Списано 26 ДКП/).isVisible());
  assert.ok(await grant.getByText(/Выдача #77/).isVisible());
  assert.equal(await grant.getByRole('link', { name: 'Искра' }).getAttribute('href'), '/guilds/8/roster/12');
  assert.equal(await detail.getByText('Победитель', { exact: true }).count(), 1);
  assert.equal(await detail.getByRole('link', { name: 'К истории аукциона' }).getAttribute('href'), path + '/history');
  assert.equal(await detail.getByRole('link', { name: 'Север' }).getAttribute('href'), '/guilds/8/roster/18');
  assert.equal(await close.count(), 0);
  assert.equal(await detail.getByRole('button', { name: 'Сделать ставку' }).count(), 0);
});

test('expiry closes the bid form, and closed and cancelled lots show only their actual outcome', async t => {
  const page = await sitePage(t, { member: true });
  const start = Date.UTC(2026, 10, 29, 12);
  await page.clock.install({ time: new Date(start) });
  await page.clock.pauseAt(new Date(start + 1000));
  const empty = lot({
    item: null, ends_at: new Date(start + 4000).toISOString(),
    bids: [], current_bid_amount: null, current_bid_character_name: null,
  });
  const state = await detailFixture(page, empty, { rights: permissions });
  await page.goto(origin + detailPath);
  const detail = detailRegion(page);
  await detail.getByRole('heading', { level: 1, name: 'Лот #41' }).waitFor();
  await detail.getByRole('button', { name: 'Сделать ставку' }).click();
  state.lots[0] = { ...empty, status: 'closed', closed_at: empty.ends_at };
  await page.clock.fastForward(5000);
  await detail.getByText('Торги завершены').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.ok(await detail.getByText('Без победителя').isVisible());
  assert.ok(await detail.getByText('Автоматически').isVisible());
  assert.ok(await detail.getByText('По этому лоту ставок пока нет.').isVisible());
  assert.equal(await detail.getByRole('region', { name: 'Выдача из хранилища' }).count(), 0);
  state.lots[0] = lot({ status: 'cancelled', closed_at: empty.ends_at });
  await page.reload();
  await detail.getByText('Лот отменён').waitFor();
  assert.equal(await detail.getByText('Победитель', { exact: true }).count(), 0);
  assert.equal(await detail.getByRole('button', { name: 'Сделать ставку' }).count(), 0);
});

test('lot details protect private data and offer retry after a temporary failure', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + detailPath);
  await guest.waitForURL(url => url.pathname === '/login');
  const page = await sitePage(t, { member: true });
  await detailFixture(page, lot());
  for (const status of [403, 404]) {
    await page.route(api + '/lots/41', route => route.fulfill({ status, json: {} }), { times: 1 });
    await page.goto(origin + detailPath);
    await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
    assert.equal(await detailRegion(page).count(), 0);
  }
  await page.route(api + '/lots/41', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.reload();
  const detail = detailRegion(page);
  await detail.getByRole('alert').waitFor();
  await detail.getByRole('button', { name: 'Повторить' }).click();
  await detail.getByRole('heading', { name: item.name }).waitFor();
});
