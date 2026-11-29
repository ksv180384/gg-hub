import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/applications/my/14';
const api = '**/api/v1/guilds/8/applications/14/';
const base = {
  id: 14,
  guild_id: 8,
  guild: { id: 8, name: 'Северный ветер' },
  character_id: 41,
  character: {
    id: 41,
    name: 'Астра',
    game: { id: 4, name: 'Throne and Liberty' },
    game_classes: [{ id: 5, name: 'Mage', name_ru: 'Маг' }],
  },
  created_at: '2026-03-14T15:46:00Z',
  form_data: {},
  kind: 'invitation',
  status: 'invitation',
  invited_by_character: { id: 12, name: 'Альтаир' },
};
const request = {
  ...base,
  kind: 'application',
  status: 'pending',
  invited_by_character: null,
  form_data: { 4: '["Походы","Рейды"]', 5: 'Готов играть вечером' },
  form_field_labels: { 4: 'Интересы', 5: 'Расписание' },
  form_field_types: { 4: 'multiselect', 5: 'textarea' },
};
const defaultComments = {
  data: [],
  meta: { default_character_id: 41, my_characters: [{ id: 41, name: 'Астра' }] },
};

async function setup(page, entry) {
  await page.route(api + 'owner', route => route.fulfill({ json: entry }));
  await page.route(api + 'comments', route => route.fulfill({ json: defaultComments }));
}

test('the detail opens from filtered history with the home header, correct sidebar selection and a return link', async t => {
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, timezone: 'Asia/Tokyo',
    } }));
    await setup(page, base);
    const history = '/applications?state=active&page=2';
    await page.route(/\/api\/v1\/user\/applications\?/, route => route.fulfill({ json: {
      data: [base], meta: { current_page: 2, last_page: 2, per_page: 20, total: 21 },
    } }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = el => el.evaluate(node => [node.clientWidth, getComputedStyle(node).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + history);
    await page.getByRole('list', { name: 'Заявки и приглашения' }).getByRole('link').click();
    const main = page.getByRole('main');
    await main.getByRole('heading', { level: 1, name: 'Северный ветер' }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.equal(await header.getByRole('link', { name: 'Гильдии', exact: true }).getAttribute('aria-current'), null);
      assert.equal(await sidebar.locator('a[href="/applications"]').getAttribute('aria-current'), 'location');
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      await menu.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
      assert.equal(await menu.locator('a[href="/applications"]').getAttribute('aria-current'), 'location');
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    for (const text of ['Ждёт вашего ответа', 'Альтаир', 'Маг', 'Throne and Liberty', 'Приглашение']) {
      assert.ok(await main.getByText(text, { exact: true }).isVisible());
    }
    assert.match(await main.locator('time').innerText(), /15\.03\.2026,? 00:46/);
    assert.equal(await main.getByRole('link', { name: 'Северный ветер' }).getAttribute('href'), '/guilds/8/info');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const back = main.getByRole('link', { name: 'Мои заявки и приглашения' });
    assert.equal(await back.getAttribute('href'), history);
    await back.click();
    await page.getByText('Страница 2 из 2').waitFor();
  }
});

test('only open entries expose actions and completed invitations keep their origin and decision', async t => {
  const page = await sitePage(t, { member: true });
  for (const [status, kind, label] of [
    ['approved', 'invitation', 'Принято'],
    ['approved', 'application', 'Принята'],
    ['rejected', 'invitation', 'Отклонено'],
    ['rejected', 'application', 'Отклонена'],
    ['withdrawn', 'application', 'Отозвана вами'],
    ['revoked', 'invitation', 'Отозвано гильдией'],
    ['approved', null, 'Одобрено'],
  ]) {
    await setup(page, {
      ...base, kind, status, reviewed_at: '2026-03-15T10:00:00Z',
      revoked_by_character: status === 'revoked' ? { id: 28, name: 'Луна' } : null,
    });
    await page.goto(origin + path);
    const main = page.getByRole('main');
    await main.getByText(label, { exact: true }).waitFor();
    const type = { invitation: 'Приглашение', application: 'Заявка', null: 'Вступление в гильдию' }[kind];
    assert.ok(await main.getByText(type, { exact: true }).isVisible());
    assert.equal(await main.getByRole('button', { name: /Отозвать|Принять|Отклонить/ }).count(), 0);
    assert.ok(await main.getByText('Дата решения', { exact: true }).isVisible());
    if (status === 'revoked') assert.ok(await main.getByText('Луна', { exact: true }).isVisible());
  }
});

test('acceptance with and without transfer and decline submit the intended decision and use the server response', async t => {
  for (const [shadow, button, endpoint, transfer, status, label] of [
    [null, 'Принять приглашение', 'accept-invitation', null, 'approved', 'Принято'],
    [37, 'Принять и перенести историю карточки №37', 'accept-invitation', 37, 'approved', 'Принято'],
    [37, 'Принять без переноса', 'accept-invitation', null, 'approved', 'Принято'],
    [null, 'Отклонить', 'decline-invitation', null, 'rejected', 'Отклонено'],
  ]) {
    const page = await sitePage(t, { width: 320, member: true });
    await setup(page, { ...base, shadow_character_id: shadow });
    const calls = [];
    const pending = Promise.withResolvers();
    await page.route(api + endpoint, async route => {
      calls.push(route.request().postDataJSON());
      await pending.promise;
      await route.fulfill({ json: { id: 14, guild_id: 8, status, kind: 'invitation', reviewed_at: '2026-03-15T10:00:00Z' } });
    });
    await page.goto(origin + path);
    const main = page.getByRole('main');
    const action = main.getByRole('button', { name: button, exact: true });
    await action.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const posted = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith(endpoint));
    await action.click();
    await posted;
    assert.ok(await main.getByRole('button', { name: 'Отклонить' }).isDisabled());
    pending.resolve();
    await main.getByText(label, { exact: true }).waitFor();
    assert.deepEqual(calls, [endpoint === 'decline-invitation' ? {} : { shadow_character_id: transfer }]);
    assert.ok(await main.getByText('Маг', { exact: true }).isVisible());
    assert.ok(await main.getByText('Альтаир', { exact: true }).isVisible());
    assert.ok(await main.getByText('Дата решения', { exact: true }).isVisible());
    assert.equal(await action.count(), 0);
  }
});

test('withdrawal can be cancelled and retried, and preserves the questionnaire and character after a short response', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page, request);
  let calls = 0;
  await page.route('**/api/v1/user/applications/active-count', route =>
    route.fulfill({ json: { data: { count: calls === 2 ? 0 : 1 } } })
  );
  await page.route(api + 'withdraw', route => {
    calls++;
    return calls === 1
      ? route.fulfill({ status: 422, json: { message: 'Не удалось отозвать заявку' } })
      : route.fulfill({ json: { id: 14, guild_id: 8, status: 'withdrawn', reviewed_at: '2026-03-15T10:00:00Z' } });
  });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  const sidebarCount = page.getByLabel('Боковое меню', { exact: true }).locator('a[href="/applications"]').getByText('1', { exact: true });
  await sidebarCount.waitFor();
  const withdraw = main.getByRole('button', { name: 'Отозвать заявку' });
  await withdraw.click();
  const dialog = page.getByRole('dialog', { name: 'Отозвать заявку?' });
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(calls, 0);
  await withdraw.click();
  await dialog.getByRole('button', { name: 'Отозвать', exact: true }).click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByRole('button', { name: 'Отозвать', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await main.getByText('Отозвана вами').waitFor();
  assert.equal(calls, 2);
  for (const value of ['Интересы', 'Походы', 'Рейды', 'Расписание', 'Маг']) {
    assert.ok(await main.getByText(value, { exact: true }).isVisible());
  }
  assert.equal(await withdraw.count(), 0);
  await sidebarCount.waitFor({ state: 'hidden' });
});

test('typed answers, legacy screenshots, and comments remain usable with a keyboard', async t => {
  const page = await sitePage(t, { width: 390, member: true });
  const screenshot = origin + '/assets/images/1.webp';
  const link = 'https://example.test/profile';
  await setup(page, {
    ...request, form_data: { ...request.form_data, 8: screenshot, 9: link },
    form_field_labels: { ...request.form_field_labels, 8: 'Экипировка', 9: 'Профиль' },
    form_field_types: { ...request.form_field_types, 8: 'screenshot', 9: 'text' },
  });
  let submitted;
  const choices = [{ id: 41, name: 'Астра' }, { id: 42, name: 'Лин' }];
  await page.route(api + 'comments', route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { data: [], meta: { my_characters: choices, default_character_id: 41 } } });
    }
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: { data: {
      id: 5, user_id: 9, author_name: 'Лин', body: submitted.body, depth: 0, children: [], created_at: base.created_at,
    } } });
  });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  const answers = main.getByRole('region', { name: 'Ответы анкеты' });
  const preview = answers.getByRole('button', { name: 'Увеличить изображение «Экипировка»' });
  await preview.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('img', { name: 'Экипировка' }).getAttribute('src'), screenshot);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await answers.getByRole('link', { name: link }).getAttribute('href'), link);
  const comments = main.getByRole('region', { name: 'Комментарии' });
  await comments.getByRole('combobox', { name: 'От имени персонажа' }).click();
  await page.getByRole('option', { name: 'Лин' }).click();
  const send = comments.getByRole('button', { name: 'Отправить', exact: true });
  assert.ok(await send.isDisabled());
  await comments.getByRole('textbox', { name: 'Текст комментария' }).fill(' Когда следующий рейд? ');
  await send.click();
  await comments.getByText('Когда следующий рейд?', { exact: true }).waitFor();
  assert.deepEqual(submitted, { body: 'Когда следующий рейд?', parent_id: null, character_id: 42 });

  await setup(page, { ...request, form_data: { 81: screenshot }, form_field_types: null, form_field_labels: null });
  await page.reload();
  await main.getByRole('button', { name: 'Увеличить изображение «Поле 81»' }).waitFor();
});

test('direct visits handle private, missing and temporarily unavailable entries', async t => {
  const guest = await sitePage(t);
  let reads = 0;
  await guest.route(api + 'owner', route => {
    reads++;
    return route.fulfill({ json: base });
  });
  await guest.goto(origin + path);
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path);
  assert.equal(reads, 0);

  const page = await sitePage(t, { member: true });
  const gate = Promise.withResolvers();
  let status = 503;
  await page.route(api + 'owner', async route => {
    await gate.promise;
    return route.fulfill({ status, json: status === 200 ? base : {} });
  });
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  await main.getByText('Загрузка записи…').waitFor({ state: 'attached' });
  gate.resolve();
  await main.getByText('Не удалось загрузить запись').waitFor();
  status = 200;
  await main.getByRole('button', { name: 'Повторить' }).click();
  await main.getByRole('heading', { name: 'Северный ветер' }).waitFor();
  for (status of [403, 404]) {
    await page.reload();
    await main.getByText('Запись не найдена').waitFor();
    assert.equal(await main.getByRole('region', { name: 'Комментарии' }).count(), 0);
    assert.equal(await main.getByRole('button', { name: /Отозвать|Принять|Отклонить/ }).count(), 0);
    assert.equal(await main.getByRole('link', { name: 'Мои заявки и приглашения' }).getAttribute('href'), '/applications');
  }
});

test('the closed author picker shows Golas before sending and uses the visible character for replies', async t => {
  const page = await sitePage(t, { width: 390, member: true });
  await setup(page, request);
  const characters = [{ id: 41, name: 'Астра' }, { id: 74, name: 'Golas' }];
  const posted = [];
  await page.route(api + 'comments', route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { data: [], meta: { my_characters: characters, default_character_id: 74 } } });
    }
    const payload = route.request().postDataJSON();
    posted.push(payload);
    return route.fulfill({ json: { data: {
      ...payload, id: posted.length, user_id: 9, depth: payload.parent_id ? 1 : 0,
      author_name: characters.find(character => character.id === payload.character_id).name,
      created_at: base.created_at, children: [],
    } } });
  });
  await page.goto(origin + path);
  const discussion = page.getByRole('region', { name: 'Комментарии' });
  const author = discussion.getByRole('combobox', { name: 'От имени персонажа' });
  await author.waitFor();
  assert.equal((await author.innerText()).trim(), 'Golas');
  const body = discussion.getByRole('textbox', { name: 'Текст комментария' });
  await body.fill('Кто идёт на рейд?');
  await discussion.getByRole('button', { name: 'Отправить', exact: true }).click();
  const first = discussion.locator('#comment-1');
  await first.getByText('Golas', { exact: true }).waitFor();
  await body.fill('Черновик отдельного комментария');
  await first.getByRole('button', { name: 'Ответить' }).click();
  assert.equal(await body.inputValue(), '');
  await discussion.getByRole('button', { name: 'Отменить ответ' }).click();
  assert.equal(await body.inputValue(), 'Черновик отдельного комментария');
  await first.getByRole('button', { name: 'Ответить' }).click();
  await author.click();
  await page.getByRole('option', { name: 'Астра', exact: true }).click();
  assert.equal((await author.innerText()).trim(), 'Астра');
  await body.fill('Я приду.');
  await discussion.getByRole('button', { name: 'Отправить', exact: true }).click();
  await first.locator('#comment-2').getByText('Астра', { exact: true }).waitFor();
  assert.equal(await body.inputValue(), 'Черновик отдельного комментария');
  const fold = first.getByRole('button', { name: 'Свернуть ответы' });
  await fold.click();
  assert.equal(await first.getByRole('button', { name: 'Развернуть ответы' }).getAttribute('aria-expanded'), 'false');
  await first.getByRole('button', { name: 'Развернуть ответы' }).click();
  assert.equal(await fold.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(posted, [
    { body: 'Кто идёт на рейд?', parent_id: null, character_id: 74 },
    { body: 'Я приду.', parent_id: 1, character_id: 41 },
  ]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('a single available author is named, an unavailable default falls back, and read-only history stays readable', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  const message = {
    id: 5, user_id: 17, author_name: 'Альтаир', body: 'До встречи!', parent_id: null,
    depth: 0, created_at: base.created_at, children: [],
  };
  let choices = [{ id: 42, name: 'Лин' }];
  const writes = [];
  await setup(page, request);
  await page.route(api + 'comments', route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { data: [message], meta: { my_characters: choices, default_character_id: 99 } } });
    }
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { ...message, id: 6, body: 'Приду', author_name: 'Лин' } });
  });
  await page.goto(origin + path);
  const discussion = page.getByRole('region', { name: 'Комментарии' });
  const form = discussion.getByRole('form', { name: 'Новый комментарий' });
  await form.getByText('Лин', { exact: true }).waitFor();
  assert.equal(await form.getByRole('combobox').count(), 0);
  await form.getByRole('textbox').fill('Приду');
  await form.getByRole('button', { name: 'Отправить' }).click();
  await discussion.locator('#comment-6').waitFor();
  assert.equal(writes[0].character_id, 42);

  choices = [];
  await page.reload();
  await discussion.getByText('Нет доступных персонажей для отправки комментария.').waitFor();
  await discussion.getByText('До встречи!', { exact: true }).waitFor();
  assert.equal(await form.count(), 0);
  assert.equal(await discussion.getByRole('button', { name: 'Ответить' }).count(), 0);
  assert.equal(writes.length, 1);
});

test('reply lines connect the parent to each avatar and end at the last reply on desktop and mobile', async t => {
  const comment = (id, parentId, body) => ({
    id,
    parent_id: parentId,
    user_id: 17,
    author_name: 'Альтаир',
    body,
    children: [],
    depth: parentId === null ? 0 : 1,
    created_at: base.created_at,
  });
  const first = comment(11, null, 'Когда собираемся на рейд?');
  first.children = [
    comment(12, 11, 'В пятницу вечером. '.repeat(8)),
    comment(13, 11, 'Договорились.'),
  ];
  const second = comment(14, null, 'Во сколько старт?');
  second.children = [comment(15, 14, 'В восемь.')];

  const aligned = (a, b) => assert.ok(Math.abs(a - b) <= 1, `Expected ${a} to align with ${b}`);
  for (const width of [320, 1440]) {
    const page = await sitePage(t, { width, member: true });
    await setup(page, request);
    await page.route(api + 'comments', route => route.fulfill({
      json: { ...defaultComments, data: [first, second] },
    }));
    await page.goto(origin + path);
    const list = page.getByRole('list', { name: 'Сообщения' });
    await list.waitFor();
    for (const id of [11, 14]) {
      const thread = list.locator(`#comment-${id}`);
      const stem = await thread.locator('.thread-stem').boundingBox();
      const toggle = thread.getByRole('button', { name: 'Свернуть ответы' });
      const button = await toggle.boundingBox();
      aligned(stem.x, button.x + button.width / 2);
      const branches = await thread.locator('.reply-branch').evaluateAll(items => items.map(item => {
        const rect = item.getBoundingClientRect();
        const elbow = getComputedStyle(item, '::before');
        const avatar = item.querySelector('.comment-item > div > div > :first-child').getBoundingClientRect();
        return {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left + parseFloat(elbow.insetInlineStart),
          width: parseFloat(elbow.width),
          height: parseFloat(elbow.height),
          avatarLeft: avatar.left,
          avatarCenter: avatar.top + avatar.height / 2,
          continues: getComputedStyle(item, '::after').content !== 'none',
        };
      }));
      assert.equal(branches.length, id === 11 ? 2 : 1);
      aligned(stem.y + stem.height, branches[0].top);
      for (const [index, branch] of branches.entries()) {
        aligned(stem.x, branch.left);
        aligned(branch.left + branch.width, branch.avatarLeft);
        aligned(branch.top + branch.height, branch.avatarCenter);
        assert.equal(branch.continues, index < branches.length - 1);
        if (branch.continues) aligned(branch.bottom, branches[index + 1].top);
      }
      await toggle.click();
      assert.equal(await thread.locator('.thread-stem').count(), 0);
      assert.equal(await thread.getByRole('list').count(), 0);
      assert.equal(await thread.locator('ul').evaluate(node => node.getBoundingClientRect().height), 0);
      await thread.getByRole('button', { name: 'Развернуть ответы' }).click();
      await thread.getByRole('list').waitFor();
    }
    const dividers = await list.locator(':scope > li').evaluateAll(items =>
      items.map(item => [getComputedStyle(item).borderTopWidth, getComputedStyle(item).borderBottomWidth])
    );
    assert.deepEqual(dividers, [['0px', '0px'], ['0px', '0px']]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('a failed send preserves the author, draft and history and a refresh keeps the chosen character', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page, request);
  let posts = 0;
  let deleted = false;
  const refreshStarted = Promise.withResolvers();
  const releaseRefresh = Promise.withResolvers();
  const choices = [{ id: 74, name: 'Golas' }, { id: 42, name: 'Лин' }];
  const message = {
    id: 11, user_id: 9, author_name: 'Golas', body: 'Предыдущая запись', parent_id: null,
    depth: 0, created_at: base.created_at, children: [],
  };
  await page.route(api + 'comments', async route => {
    if (route.request().method() === 'GET') {
      const data = deleted ? [] : [message];
      if (deleted && posts === 1) {
        refreshStarted.resolve();
        await releaseRefresh.promise;
      } else if (posts === 2) {
        data.push({ ...message, id: 12, author_name: 'Лин', body: 'Новый комментарий' });
      }
      return route.fulfill({ json: {
        data,
        meta: { my_characters: choices, default_character_id: 74 },
      } });
    }
    posts++;
    const payload = route.request().postDataJSON();
    assert.equal(payload.character_id, 42);
    return posts === 1
      ? route.fulfill({ status: 422, json: { message: 'Попробуйте ещё раз.' } })
      : route.fulfill({ json: { ...message, id: 12, author_name: 'Лин', body: payload.body } });
  });
  await page.route(api + 'comments/11', route => {
    assert.equal(route.request().method(), 'DELETE');
    deleted = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + path);
  const discussion = page.getByRole('region', { name: 'Комментарии' });
  const picker = discussion.getByRole('combobox', { name: 'От имени персонажа' });
  await picker.click();
  await page.getByRole('option', { name: 'Лин' }).click();
  const body = discussion.getByRole('textbox');
  await body.fill('Новый комментарий');
  const send = discussion.getByRole('button', { name: 'Отправить' });
  await send.click();
  await discussion.getByRole('alert').getByText('Попробуйте ещё раз.').waitFor();
  assert.equal(await body.inputValue(), 'Новый комментарий');
  const previous = discussion.locator('#comment-11');
  await previous.getByText('Предыдущая запись').waitFor();
  await previous.getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await refreshStarted.promise;
  assert.equal((await picker.innerText()).trim(), 'Лин');
  await send.click();
  await discussion.locator('#comment-12').getByText('Лин').waitFor();
  releaseRefresh.resolve();
  await previous.waitFor({ state: 'detached' });
  assert.ok(await discussion.locator('#comment-12').isVisible());
  assert.equal((await picker.innerText()).trim(), 'Лин');
  assert.equal(posts, 2);
});
