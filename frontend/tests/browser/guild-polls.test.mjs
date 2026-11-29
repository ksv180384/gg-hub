import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/polls';
const api = '**/api/v1/guilds/8/polls';
const settings = '**/api/v1/guilds/8/settings';
const question = 'Когда собираемся на осаду?';
const characters = [{ id: 11, name: 'Golas' }, { id: 22, name: 'Луна' }];
const permissions = ['dobavliat', 'redaktirovat', 'zakryvat', 'sbrasyvat', 'udaliat']
  .map(action => action + '-gollosovanie');

function poll(id, title, fields = {}) {
  return {
    id, guild_id: 8, title, description: 'Выберите удобное время сбора.',
    created_at: '2026-10-24T17:00:00Z', ends_at: null,
    total_votes: 3, is_closed: false, is_anonymous: false,
    my_vote_option_id: 1, my_vote_character_id: 22,
    options: [
      { id: 1, text: 'В субботу вечером', votes_count: 2, voters: [{ character_id: 22, name: 'Луна' }] },
      { id: 2, text: 'В воскресенье утром', votes_count: 1, voters: [{ character_id: 34, name: 'Север' }] },
    ],
    ...fields,
  };
}

async function setup(t, { width = 1280, theme = 'dark', rights = [], chars = characters, records } = {}) {
  const page = await sitePage(t, { member: true, width });
  const state = { polls: records ?? [
    poll(9, 'Распределение наград', { is_closed: true, created_at: '2026-10-28T18:30:00Z' }),
    poll(3, question),
    poll(4, 'Кого пригласить в рейд?', {
      is_anonymous: true, created_at: '2026-10-23T18:30:00Z', my_vote_option_id: null,
      total_votes: 1, options: [
        { id: 3, text: 'Лучника', votes_count: 1, voters: [{ name: 'Скрытый ник' }] },
        { id: 4, text: 'Целителя', votes_count: 0 },
      ],
    }),
  ] };
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Участник', email: 'member@example.test', guild_ids: [8], theme_preference: theme,
    timezone: 'Europe/Moscow',
  } }));
  await page.route(settings, route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', my_permission_slugs: rights, my_characters: chars,
  } } }));
  await page.route(api, route => route.fulfill({ json: { data: state.polls } }));
  await page.route(api + '/3', route => route.fulfill({ json: { data: state.polls.find(p => p.id === 3) } }));
  return { page, state };
}

function card(page, title = question) {
  return page.getByRole('article', { name: title, exact: true });
}
function menu(page, title = question) {
  return card(page, title).getByRole('button', { name: 'Действия с голосованием «' + title + '»' });
}

test('the guild page uses the home shell, orders polls and filters by their current status', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const { page } = await setup(t, { width, theme });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = loc => loc.evaluate(el => [el.getBoundingClientRect().width, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width >= 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const main = page.getByRole('main');
    await card(page).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.equal(await sidebar.getByRole('link', { name: 'Голосования', exact: true }).getAttribute('aria-current'), 'page');
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const drawer = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await drawer.getByRole('link', { name: 'Голосования', exact: true }).getAttribute('href'), path);
      await drawer.getByLabel('Закрыть').click();
    }
    const headings = () => main.getByRole('heading', { level: 2 }).allTextContents();
    assert.deepEqual(await headings(), [question, 'Кого пригласить в рейд?', 'Распределение наград']);
    assert.equal(await main.getByRole('link', { name: 'О гильдии «Северный ветер»' }).getAttribute('href'), '/guilds/8/info');
    assert.equal(await main.getByRole('button', { name: 'Создать голосование' }).count(), 0);
    await main.getByRole('button', { name: 'Завершённые 1' }).click();
    assert.deepEqual(await headings(), ['Распределение наград']);
    assert.equal(await main.getByRole('button', { name: /В субботу вечером/ }).count(), 0);
    await main.getByRole('button', { name: 'Активные 2' }).click();
    assert.deepEqual(await headings(), [question, 'Кого пригласить в рейд?']);
    assert.equal(await card(page).getByRole('combobox').innerText(), 'Луна');
    assert.match(await card(page).getByRole('button', { name: /В субботу вечером/ }).innerText(), /67%/);
    await card(page).getByRole('button', { name: 'Участники' }).click();
    await card(page).getByText('Север', { exact: true }).waitFor();
    assert.equal(await main.getByText('Скрытый ник').count(), 0);
    assert.equal(await card(page, 'Кого пригласить в рейд?').getByRole('button', { name: 'Участники' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('members can switch their vote, withdraw it, and retry after a failure without losing the list', async t => {
  const { page, state } = await setup(t);
  const current = state.polls.find(p => p.id === 3);
  const calls = [];
  await page.route(api + '/3/vote', route => {
    const payload = route.request().postDataJSON();
    calls.push([route.request().method(), payload]);
    if (calls.length === 1) return route.fulfill({ status: 422, json: { message: 'Голос не принят.' } });
    current.my_vote_option_id = payload.option_id ?? null;
    current.my_vote_character_id = payload.option_id ? payload.character_id : null;
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + path);
  await card(page).getByRole('combobox').click();
  await page.getByRole('option', { name: 'Golas' }).click();
  const sunday = card(page).getByRole('button', { name: /В воскресенье утром/ });
  await sunday.click();
  await card(page).getByRole('alert').getByText('Голос не принят.').waitFor();
  assert.equal(await page.getByRole('article').count(), 3);
  await sunday.click();
  await card(page).getByRole('button', { name: /В воскресенье утром/, pressed: true }).waitFor();
  await card(page).getByRole('button', { name: 'Отозвать голос' }).click();
  await card(page).getByRole('button', { name: 'Отозвать голос' }).waitFor({ state: 'detached' });
  assert.deepEqual(calls, [
    ['POST', { option_id: 2, character_id: 11 }],
    ['POST', { option_id: 2, character_id: 11 }],
    ['DELETE', { character_id: 11 }],
  ]);
});

test('creation and editing use validated fields, preserve anonymity and explain the vote reset', async t => {
  const { page } = await setup(t, { width: 390, rights: permissions });
  let created;
  let updated;
  const title = 'Нужен ли второй рейд?';
  await page.route(api, route => {
    if (route.request().method() !== 'POST') return route.fallback();
    created = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { data: poll(10, created.title, {
      total_votes: 0, my_vote_option_id: null, my_vote_character_id: null,
      is_anonymous: created.is_anonymous, options: created.options.map((text, i) => ({ id: i + 1, text, votes_count: 0 })),
    }) } });
  });
  await page.route(api + '/10', route => {
    updated = route.request().postDataJSON();
    return route.fulfill({ json: { data: poll(10, updated.title, { is_anonymous: updated.is_anonymous }) } });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Создать голосование' }).click();
  const form = page.getByRole('dialog', { name: 'Новое голосование' });
  const submit = form.getByRole('button', { name: 'Создать', exact: true });
  await submit.click();
  await form.getByText('Укажите вопрос голосования.').waitFor();
  await form.getByLabel('Вопрос голосования').fill(title);
  await submit.click();
  await form.getByText('Добавьте минимум два варианта ответа.').waitFor();
  await form.getByLabel('Вариант 1', { exact: true }).fill('Да');
  await form.getByLabel('Вариант 2', { exact: true }).fill('Нет');
  await form.getByRole('button', { name: 'Добавить вариант' }).click();
  await form.getByRole('button', { name: 'Удалить вариант 3' }).click();
  await form.getByLabel('Дата и время окончания').fill('2020-01-01T12:00');
  await submit.click();
  await form.getByText('Выберите дату окончания в будущем.').waitFor();
  await form.getByLabel('Дата и время окончания').fill('');
  await form.getByLabel('От имени персонажа').click();
  await page.getByRole('option', { name: 'Луна' }).click();
  await submit.click();
  await card(page, title).waitFor();
  assert.deepEqual(created, {
    title, description: null, options: ['Да', 'Нет'], created_by_character_id: 22, is_anonymous: true, ends_at: null,
  });
  await menu(page, title).click();
  await page.getByRole('menuitem', { name: 'Редактировать' }).click();
  const edit = page.getByRole('dialog', { name: 'Редактировать голосование' });
  assert.ok(await edit.getByRole('checkbox', { name: 'Анонимное голосование' }).isDisabled());
  assert.equal(await edit.getByLabel('Вариант 2', { exact: true }).inputValue(), 'Нет');
  await edit.getByLabel('Вопрос голосования').fill('Нужен ли третий рейд?');
  await edit.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await card(page, 'Нужен ли третий рейд?').waitFor();
  assert.equal(updated.is_anonymous, true);
  await menu(page).click();
  await page.getByRole('menuitem', { name: 'Редактировать' }).click();
  await edit.getByRole('button', { name: 'Сохранить и сбросить голоса' }).waitFor();
  await edit.getByRole('button', { name: 'Отмена' }).click();
});

test('management actions require confirmation, respect permissions and update the status counts', async t => {
  const { page } = await setup(t, { rights: permissions.slice(2), records: [poll(3, question)] });
  const calls = [];
  await page.route(api + '/3/**', route => {
    const action = route.request().url().split('/').pop();
    calls.push(action);
    return route.fulfill({ json: { data: poll(3, question, {
      is_closed: action === 'close', total_votes: action === 'close' ? 3 : 0,
    }) } });
  });
  await page.route(api + '/3', route => {
    calls.push('delete');
    return calls.filter(call => call === 'delete').length === 1
      ? route.fulfill({ status: 503, json: { message: 'Удаление недоступно.' } })
      : route.fulfill({ status: 204 });
  });
  await page.goto(origin + path);
  async function ask(label) {
    await menu(page).click();
    assert.equal(await page.getByRole('menuitem', { name: 'Редактировать' }).count(), 0);
    await page.getByRole('menuitem', { name: label, exact: true }).click();
    return page.getByRole('dialog');
  }
  const cancel = await ask('Закрыть голосование');
  await cancel.getByRole('button', { name: 'Отмена' }).click();
  assert.deepEqual(calls, []);
  const close = await ask('Закрыть голосование');
  await close.getByRole('button', { name: 'Закрыть голосование' }).click();
  await card(page).getByText('Завершено', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Активные 0' }).click();
  await page.getByText('Нет активных голосований.').waitFor();
  await page.getByRole('button', { name: 'Показать все' }).click();
  const reset = await ask('Сбросить голоса');
  await reset.getByRole('button', { name: 'Сбросить' }).click();
  await card(page).getByText('Всего голосов · 0').waitFor();
  const del = await ask('Удалить');
  await del.getByRole('button', { name: 'Удалить' }).click();
  await del.getByRole('alert').getByText('Удаление недоступно.').waitFor();
  await del.getByRole('button', { name: 'Удалить' }).click();
  await page.getByText('Пока нет голосований.').waitFor();
  assert.deepEqual(calls, ['close', 'reset', 'delete', 'delete']);
});

test('failed loads can be retried, members without characters can read results and access denials are handled', async t => {
  const { page } = await setup(t, { chars: [] });
  await page.route(api, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  await page.getByText('Не удалось загрузить голосования.').waitFor();
  await page.getByRole('main').getByRole('button', { name: 'Повторить' }).click();
  await card(page).waitFor();
  assert.equal(await card(page).getByRole('button', { name: /В субботу вечером/ }).count(), 0);
  await page.route(settings, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.reload();
  await page.getByText('Не удалось загрузить персонажей и права гильдии.').waitFor();
  assert.ok(await card(page).isVisible());
  await page.getByRole('main').getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('link', { name: 'О гильдии «Северный ветер»' }).waitFor();
  await page.route(api, route => route.fulfill({ status: 403, json: {} }));
  await page.reload();
  await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  const guest = await sitePage(t);
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login');
});

test('live results follow the guild channel and a late fetch cannot restore a deleted poll', { timeout: 20000 }, async t => {
  const { page } = await setup(t);
  const subscribers = new Set();
  const joined = Promise.withResolvers();
  await page.routeWebSocket(url => url.pathname === '/socket.io/', socket => {
    socket.send('0' + JSON.stringify({ sid: 'testing', upgrades: [], pingInterval: 25000, pingTimeout: 20000 }));
    socket.onMessage(message => {
      if (typeof message !== 'string') return;
      if (message.startsWith('40')) socket.send('40{"sid":"testing"}');
      if (message.startsWith('42')) {
        const [event, room] = JSON.parse(message.slice(2));
        if (event === 'guild-polls:join' && room.guildId === 8) {
          subscribers.add(socket);
          // Both the header and the guild page subscribe to this channel.
          if (subscribers.size === 2) joined.resolve();
        }
      }
    });
  });
  const push = (event, guildId = 8) => {
    const packet = JSON.stringify([event, { guildId, pollId: 3 }]);
    for (const socket of subscribers) socket.send('42' + packet);
  };
  await page.goto(origin + path);
  await card(page).waitFor();
  await joined.promise;
  // Only the poll page requests an individual record; header widgets refresh their own list.
  const refreshed = poll(3, 'Голосование обновлено');
  await page.route(api + '/3', route => route.fulfill({ json: { data: refreshed } }));
  push('guild-poll:changed');
  await card(page, refreshed.title).waitFor();
  push('guild-poll:deleted', 99);
  assert.ok(await card(page, refreshed.title).isVisible());
  const delayed = Promise.withResolvers();
  await page.route(api + '/3', route => delayed.resolve(route), { times: 1 });
  push('guild-poll:changed');
  const late = await delayed.promise;
  push('guild-poll:deleted');
  await card(page, refreshed.title).waitFor({ state: 'detached' });
  const done = page.waitForResponse(response => response.url().endsWith('/polls/3'));
  await late.fulfill({ json: { data: refreshed } });
  await (await done).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await card(page, refreshed.title).count(), 0);
});
