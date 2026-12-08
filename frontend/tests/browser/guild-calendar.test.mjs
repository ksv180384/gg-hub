import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/calendar';
const calendarUrl = path + '?date=2026-03-08';
const api = '**/api/v1/guilds/8/events';
const settings = '**/api/v1/guilds/8/settings';
const listApi = /\/api\/v1\/guilds\/8\/events\?/;
const add = 'dobavliat-sobytie-kalendar';
const edit = 'redaktirovat-sobytie-kalendar';
const remove = 'udaliat-sobytie-kalendar';

const meeting = {
  id: 1,
  guild_id: 8,
  title: 'Сбор гильдии',
  starts_at: '2026-03-08T05:30:00Z',
  description: 'Встречаемся в замке.',
  ends_at: null,
  recurrence: null,
  recurrence_ends_at: null,
  creator: { id: 42, name: 'Астра' },
  declined_characters: [{ id: 56, name: 'Лин' }],
};
const weekly = {
  ...meeting,
  id: 2,
  title: 'Ночной рейд',
  starts_at: '2026-02-28T17:15:00Z',
  recurrence: 'weekly',
  recurrence_ends_at: '2026-03-15T14:59:00Z',
};
const multiDay = {
  ...meeting,
  id: 3,
  title: 'Осадный турнир',
  starts_at: '2026-03-07T06:00:00Z',
  ends_at: '2026-03-08T02:00:00Z',
};

async function setup(t, { width = 1280, theme = 'dark', permissions = [], events, discord = true } = {}) {
  const page = await sitePage(t, { width, member: true });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
  const state = { events: events ?? [meeting, weekly, multiDay] };
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, email: 'member@example.test', name: 'Офицер', guild_ids: [8], theme_preference: theme,
  } }));
  await page.route(settings, route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', my_permission_slugs: permissions,
    my_characters: [{ id: 41, name: 'Golas' }, { id: 42, name: 'Астра' }],
    discord_notify_event_starting: discord,
  } } }));
  await page.route(listApi, route => route.fulfill({ json: { data: state.events } }));
  return { page, state };
}

test('calendar shares the home shell and shows local occurrences and full daily agenda at both widths', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const { page } = await setup(t, { width, theme });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + calendarUrl);
    const main = page.getByRole('main');
    const agenda = main.getByRole('list', { name: 'События выбранного дня' });
    await agenda.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
    assert.equal(await main.getByRole('link', { name: 'О гильдии «Северный ветер»' }).getAttribute('href'), '/guilds/8/info');
    const entries = agenda.getByRole('button');
    assert.deepEqual(await entries.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))), [
      'Открыть событие «Осадный турнир»', 'Открыть событие «Ночной рейд»', 'Открыть событие «Сбор гильдии»',
    ]);
    assert.deepEqual(await agenda.locator('time').allTextContents(), ['Идёт', '02:15', '14:30']);
    assert.equal(await main.getByRole('button', { name: /Добавить событие|Редактировать|Удалить/ }).count(), 0);
    const grid = main.getByRole('region', { name: 'Календарная сетка' });
    const day = grid.getByRole('button', { name: /^8 марта 2026.*событий 3/ });
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    if (width >= 640) {
      await day.locator('..').getByRole('button', { name: /^Все события за/ }).click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'calendar-agenda-title');
      const pill = day.locator('..').getByRole('button', { name: 'Ночной рейд', exact: true });
      await pill.focus();
      await page.keyboard.press('Enter');
    } else {
      assert.equal(await day.locator('..').getByRole('button', { name: 'Ночной рейд' }).count(), 0);
      await entries.nth(1).click();
    }
    const dialog = page.getByRole('dialog', { name: 'Ночной рейд' });
    await dialog.waitFor();
    assert.equal(await dialog.locator('time').first().getAttribute('datetime'), '2026-03-07T17:15:00.000Z');
    assert.ok(await dialog.getByText('Еженедельно').isVisible());
    assert.ok(await dialog.getByText('Астра', { exact: true }).isVisible());
    assert.ok(await dialog.getByText('Встречаемся в замке.').isVisible());
    await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
    await grid.getByRole('button', { name: /^9 марта 2026/ }).click();
    await main.getByText('На этот день событий нет.').waitFor();
    await main.getByRole('heading', { name: 'События на 9 марта' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('navigating by month, year and today selects the day and discards a late month response', async t => {
  const { page } = await setup(t);
  await page.goto(origin + path + '?date=2026-03-31');
  const main = page.getByRole('main');
  const grid = main.getByRole('region', { name: 'Календарная сетка' });
  await main.getByText('На этот день событий нет.').waitFor();
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(listApi, async route => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get('from') === '2026-03-29') {
      started.resolve();
      await release.promise;
      return route.fulfill({ json: { data: [{ ...meeting, title: 'Устаревший ответ', starts_at: '2027-04-30T07:00:00Z' }] } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await grid.getByRole('button', { name: 'Следующий месяц' }).click();
  await started.promise;
  await main.getByRole('heading', { name: 'События на 30 апреля' }).waitFor();
  await grid.getByRole('button', { name: 'Следующий год' }).click();
  await grid.getByRole('heading', { name: /апрель 2027/i }).waitFor();
  await main.getByText('На этот день событий нет.').waitFor();
  const done = page.waitForEvent('requestfinished', req => listApi.test(req.url()) && req.url().includes('from=2026-03-29'));
  release.resolve();
  await done;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await main.getByText('Устаревший ответ', { exact: true }).count(), 0);
  assert.equal(await grid.getByRole('button', { name: /^30 апреля 2027/ }).getAttribute('aria-pressed'), 'true');
  await grid.getByRole('button', { name: 'Предыдущий год' }).click();
  await grid.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert.equal(await grid.getByRole('button', { name: /^30 марта 2026/ }).getAttribute('aria-pressed'), 'true');
  await grid.getByRole('button', { name: 'Сегодня', exact: true }).click();
  assert.equal(await grid.locator('button[aria-current="date"]').getAttribute('aria-pressed'), 'true');
});

test('event forms keep the chosen author, validate recurrence and preserve input on a failed save', async t => {
  const { page, state } = await setup(t, { permissions: [add, edit, remove], width: 390 });
  const sent = [];
  await page.route(api, route => {
    const data = route.request().postDataJSON();
    sent.push(data);
    if (sent.length === 1) return route.fulfill({ status: 422, json: { message: 'Попробуйте ещё раз.' } });
    const created = { ...meeting, ...data, id: 10 };
    state.events.push(created);
    return route.fulfill({ status: 201, json: created });
  });
  await page.goto(origin + calendarUrl);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Добавить событие' }).click();
  const form = page.getByRole('dialog', { name: 'Новое событие' });
  await form.getByText(/Событие хранится в календаре 3 месяца после окончания/).waitFor();
  await form.getByRole('button', { name: 'Создать' }).click();
  assert.equal(sent.length, 0);
  assert.equal(await form.getByLabel('Начало', { exact: true }).inputValue(), '2026-03-08T00:00');
  await form.getByLabel('Название', { exact: true }).fill(' Вечерний сбор ');
  await form.getByRole('combobox', { name: 'От имени персонажа' }).click();
  await page.getByRole('option', { name: 'Астра' }).click();
  await form.getByLabel('Начало', { exact: true }).fill('2026-03-08T20:00');
  await form.getByRole('combobox', { name: 'Повторение' }).click();
  await page.getByRole('option', { name: 'Ежедневно' }).click();
  await form.getByLabel('Повторять до').fill('2026-03-07T20:00');
  await form.getByRole('button', { name: 'Создать' }).click();
  assert.equal(sent.length, 0);
  await form.getByLabel('Повторять до').fill('2026-03-16T20:00');
  await form.getByLabel('Описание', { exact: true }).fill('Подготовить припасы');
  await form.getByRole('checkbox', { name: 'Отправлять оповещение в Discord' }).uncheck();
  await form.getByRole('button', { name: 'Создать' }).click();
  await form.getByRole('alert').getByText('Попробуйте ещё раз.').waitFor();
  await form.getByRole('button', { name: 'Создать' }).click();
  await form.waitFor({ state: 'hidden' });
  assert.deepEqual(sent[1], {
    title: 'Вечерний сбор', character_id: 42, description: 'Подготовить припасы',
    starts_at: '2026-03-08T11:00:00.000Z', recurrence: 'daily',
    recurrence_ends_at: '2026-03-16T11:00:00.000Z', send_discord_notification: false,
  });
  await main.getByRole('button', { name: 'Открыть событие «Вечерний сбор»' }).click();
  await page.getByRole('dialog', { name: 'Вечерний сбор' }).getByRole('button', { name: 'Редактировать' }).click();
  const editing = page.getByRole('dialog', { name: 'Редактировать событие' });
  assert.ok(await editing.getByText('Изменения применятся ко всем повторениям события.').isVisible());
  let update;
  await page.route(api + '/10', route => {
    update = route.request().postDataJSON();
    assert.equal(route.request().method(), 'PUT');
    state.events = state.events.map(event => event.id === 10 ? { ...event, ...update } : event);
    return route.fulfill({ json: state.events.at(-1) });
  });
  await editing.getByRole('combobox', { name: 'Повторение' }).click();
  await page.getByRole('option', { name: 'Один раз' }).click();
  await editing.getByRole('button', { name: 'Сохранить' }).click();
  await editing.waitFor({ state: 'hidden' });
  assert.equal(update.recurrence_ends_at, null);
  assert.equal(update.recurrence, null);
  assert.equal('character_id' in update, false);
});

test('only granted actions are shown and deleting a series requires confirmation and supports retry', async t => {
  const { page, state } = await setup(t, { permissions: [remove], discord: false });
  let attempts = 0;
  await page.route(api + '/2', route => {
    assert.equal(route.request().method(), 'DELETE');
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 503, json: { message: 'Попробуйте позднее' } });
    state.events = state.events.filter(event => event.id !== 2);
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + calendarUrl);
  const agenda = page.getByRole('list', { name: 'События выбранного дня' });
  const trigger = agenda.getByRole('button', { name: 'Удалить «Ночной рейд»' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Удалить событие?' });
  assert.match(await dialog.innerText(), /все повторения события «Ночной рейд»/);
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(attempts, 0);
  assert.equal(await page.getByRole('button', { name: /Добавить событие|Редактировать/ }).count(), 0);
  await trigger.click();
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await agenda.getByRole('button', { name: 'Открыть событие «Сбор гильдии»' }).waitFor();
  assert.equal(await trigger.count(), 0);
});

test('private, missing and temporarily unavailable calendars do not look like an empty agenda', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
  const { page } = await setup(t);
  for (const status of [403, 404, 503]) {
    await page.route(listApi, route => route.fulfill({ status, json: {} }), { times: 1 });
    await page.goto(origin + calendarUrl);
    if (status === 503) {
      await page.getByRole('alert').getByText('Не удалось загрузить календарь.').waitFor();
      await page.getByRole('button', { name: 'Повторить' }).click();
      await page.getByRole('list', { name: 'События выбранного дня' }).waitFor();
    } else {
      await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
      assert.equal(await page.getByRole('list', { name: 'События выбранного дня' }).count(), 0);
    }
  }
});
