import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const bank = '/guilds/8/bank';
const path = bank + '/dkp-history';
const contextApi = '**/api/v1' + bank + '/context';
const ledgerApi = '**/api/v1/guilds/8/dkp/ledger?*';
const credit = {
  id: 18,
  source: 'event',
  event_history: { title: 'Осада замка' },
  user: { id: 7, name: 'Север' },
  actor_user: { id: 8, name: 'Лира' },
  occurred_at: '2026-11-12T15:00:00Z',
  reason: 'Победа в рейде',
  amount: 25,
  balance_after: 100,
};
const debit = {
  id: 17,
  source: 'auction',
  guild_bank_item: { name: 'Клинок рассвета' },
  character: { id: 91, name: 'Искра' },
  occurred_at: '2026-11-12T12:00:00Z',
  amount: -12,
  balance_after: 0,
};
const transfer = {
  id: 16,
  source: 'shadow_transfer',
  occurred_at: '2026-11-12T10:00:00Z',
  amount: 0,
  balance_after: 0,
};
const older = {
  ...credit,
  id: 15,
  event_history: { title: 'Оборона заставы' },
  occurred_at: '2026-11-10T12:00:00Z',
};

function response(data, page = 1, last = 1, total = data.length) {
  return { data, meta: { current_page: page, last_page: last, per_page: 50, total } };
}

async function fixture(page, enabled = true) {
  await page.route(contextApi, route => route.fulfill({ json: { data: { dkp_enabled: enabled } } }));
  await page.route('**/api/v1/event-history-titles?*', route => route.fulfill({ json: {
    data: [{ id: 3, name: 'Осада замка' }],
  } }));
}

test('the ledger uses the home shell and groups signed changes and balances by local day across pages', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Лира', email: 'member@example.test', guild_ids: [8], theme_preference: theme,
    } }));
    await fixture(page);
    let failNextPage = true;
    await page.route(ledgerApi, route => {
      if (new URL(route.request().url()).searchParams.get('page') === '1') {
        return route.fulfill({ json: response([credit, debit], 1, 2, 4) });
      }
      if (failNextPage) {
        failNextPage = false;
        return route.fulfill({ status: 503, json: { message: 'Связь прервалась' } });
      }
      return route.fulfill({ json: response([transfer, older], 2, 2, 4) });
    });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const ledger = page.getByRole('region', { name: 'История ДКП', exact: true });
    const entries = ledger.getByRole('listitem');
    await entries.first().waitFor();
    assert.ok(await ledger.getByText(/Операции ДКП хранятся 1 год со дня записи/).isVisible());
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
    assert.equal(await ledger.getByRole('link', { name: 'К хранилищу' }).getAttribute('href'), bank);
    const first = entries.first();
    for (const text of ['Осада замка', 'Победа в рейде', 'Север', 'Инициатор Лира', '+25 ДКП', 'Баланс после операции 100']) {
      assert.ok(await first.getByText(text, { exact: true }).isVisible(), text);
    }
    assert.ok(await entries.nth(1).getByText('Искра', { exact: true }).isVisible());
    assert.ok(await entries.nth(1).getByText('-12 ДКП', { exact: true }).isVisible());
    assert.ok(await entries.nth(1).getByText('Баланс после операции 0').isVisible());
    const firstDay = ledger.getByRole('region', { name: '12 ноября 2026 г.' });
    assert.ok(await firstDay.getByRole('button', { name: 'К предыдущей дате' }).isDisabled());
    assert.ok(await firstDay.getByRole('button', { name: 'К следующей дате' }).isDisabled());
    await ledger.getByRole('button', { name: 'Загрузить ещё' }).click();
    await ledger.getByRole('alert').getByText('Связь прервалась').waitFor();
    assert.equal(await entries.count(), 2);
    await ledger.getByRole('button', { name: 'Повторить загрузку' }).click();
    await ledger.getByText('Оборона заставы').waitFor();
    assert.ok(await firstDay.getByRole('button', { name: 'К следующей дате' }).isEnabled());
    const lastDay = ledger.getByRole('region', { name: '10 ноября 2026 г.' });
    assert.ok(await lastDay.getByRole('button', { name: 'К следующей дате' }).isDisabled());
    assert.ok(await lastDay.getByRole('button', { name: 'К предыдущей дате' }).isEnabled());
    const groups = ledger.getByRole('list');
    assert.equal(await groups.count(), 2);
    assert.equal(await groups.first().getByRole('listitem').count(), 3);
    assert.ok(await entries.nth(2).getByText('0 ДКП', { exact: true }).isVisible());
    assert.ok(await entries.nth(2).getByText('Перенос ДКП при привязке').isVisible());
    assert.deepEqual((await ledger.getByRole('heading', { level: 3 }).allTextContents()).map(day => day.trim()), [
      '12 ноября 2026 г.', '10 ноября 2026 г.',
    ]);
    assert.equal(await ledger.getByRole('button', { name: 'Загрузить ещё' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('compact filters combine with exact recipient and ignore an obsolete response after reset', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  await fixture(page);
  const delayed = Promise.withResolvers();
  const queries = [];
  await page.route(ledgerApi, async route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    if (query.get('user_name') === 'Север') await delayed.promise;
    return route.fulfill({ json: response(query.has('source') ? [] : [credit]) });
  });
  await page.goto(origin + path + '?user_id=7&member_name=Север');
  const ledger = page.getByRole('region', { name: 'История ДКП', exact: true });
  const filters = ledger.getByRole('button', { name: /^Фильтры/ });
  await ledger.getByRole('listitem').getByText('Осада замка', { exact: true }).waitFor();
  assert.equal(await filters.getAttribute('aria-expanded'), 'false');
  await filters.click();
  await ledger.getByLabel('Источник', { exact: true }).click();
  await page.getByRole('option', { name: 'Ручная корректировка' }).click();
  await ledger.getByText('По заданным фильтрам операций нет.').waitFor();
  await ledger.getByLabel('Событие', { exact: true }).click();
  const eventRequest = page.waitForRequest(req => new URL(req.url()).searchParams.get('event_history_title_id') === '3');
  await page.getByRole('option', { name: 'Осада замка' }).click();
  await eventRequest;
  await filters.click();
  assert.ok(await ledger.getByLabel('Источник', { exact: true }).isHidden());
  assert.match(await filters.innerText(), /2/);
  const searchRequest = page.waitForRequest(req => new URL(req.url()).searchParams.get('user_name') === 'Север');
  await ledger.getByLabel('Ник пользователя').fill('Север');
  const requested = new URL((await searchRequest).url()).searchParams;
  assert.deepEqual([requested.get('source'), requested.get('event_history_title_id'), requested.get('user_id')], ['manual', '3', '7']);
  try {
    await ledger.getByRole('button', { name: 'Сбросить фильтр' }).click();
    await ledger.getByRole('listitem').getByText('Осада замка', { exact: true }).waitFor();
  } finally {
    const late = page.waitForResponse(res => new URL(res.url()).searchParams.get('user_name') === 'Север');
    delayed.resolve();
    await late;
  }
  assert.equal(await ledger.getByRole('listitem').count(), 1);
  assert.equal(await ledger.getByLabel('Ник пользователя').inputValue(), '');
  assert.ok(!queries.at(-1).has('user_id'));
  assert.equal(new URL(page.url()).search, '');
});

test('access, disabled DKP, empty history and retry render distinct states', async t => {
  const guest = await sitePage(t);
  let reads = 0;
  guest.on('request', req => { if (req.url().includes('/dkp/ledger')) reads++; });
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(reads, 0);

  const page = await sitePage(t, { member: true });
  await fixture(page, false);
  await page.route(contextApi, route => route.fulfill({ status: 403, json: {} }), { times: 1 });
  let ledgerReads = 0;
  await page.route(ledgerApi, route => {
    ledgerReads++;
    return route.fulfill({ json: response([]) });
  });
  await page.goto(origin + path);
  await page.getByRole('alert').getByText('История ДКП этой гильдии недоступна.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('Система ДКП отключена в этой гильдии.').waitFor();
  assert.equal(ledgerReads, 0);
  await fixture(page);
  await page.route(ledgerApi, route => route.fulfill({ status: 503, json: { message: 'Временная ошибка' } }), { times: 1 });
  await page.reload();
  await page.getByRole('alert').getByText('Временная ошибка').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('В гильдии пока нет операций ДКП.').waitFor();
  assert.equal(ledgerReads, 1);
});
