import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const moderationPermissions = ['skryvat-kommentarii', 'udaliat-kommentarii'];

function comment(id, extra = {}) {
  return {
    id,
    post_id: 7,
    post_title: 'План рейда',
    guild_id: 8,
    guild_name: 'Север',
    user_id: 50,
    author_name: 'Лиса',
    author_avatar_url: null,
    body: `Сообщение ${id}`,
    is_hidden: false,
    is_deleted: false,
    created_at: '2026-03-14T15:00:00Z',
    ...extra,
  };
}

function applicationComment(id, extra = {}) {
  const { post_id, post_title, ...fields } = comment(id);
  return { ...fields, application_id: 14, application_status: 'pending', ...extra };
}

async function prepare(t, rows, { permissions = moderationPermissions, width = 1280, resource = 'comments' } = {}) {
  const page = await sitePage(t, { mode: 'admin', member: true, width });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: {
      id: 1,
      name: 'Модератор',
      email: 'moderator@example.test',
      permissions: ['admnistrirovanie', ...permissions],
    },
  }));
  await page.route(`**/api/v1/admin/${resource}?*`, route => {
    const params = new URL(route.request().url()).searchParams;
    const matches = rows.filter(row => {
      const status = row.is_deleted ? 'deleted' : row.is_hidden ? 'hidden' : 'visible';
      return (!params.has('status') || params.get('status') === status)
        && (!params.has('post_id') || Number(params.get('post_id')) === row.post_id)
        && (!params.has('application_id') || Number(params.get('application_id')) === row.application_id)
        && (!params.has('search') || (row.body + ' ' + row.author_name).includes(params.get('search')));
    });
    const current = Number(params.get('page'));
    const size = Number(params.get('per_page'));
    return route.fulfill({
      json: {
        data: matches.slice((current - 1) * size, current * size),
        meta: {
          current_page: current,
          per_page: size,
          last_page: Math.max(1, Math.ceil(matches.length / size)),
          total: matches.length,
        },
      },
    });
  });
  return page;
}

test('the displayed character name opens the comment author’s account in user management', async t => {
  const page = await prepare(t, [
    comment(1, { user_id: 72 }),
    comment(2, { is_hidden: true }),
    comment(3, { user_id: null, author_name: 'Неизвестный' }),
  ]);
  await page.route('**/api/v1/users/50', route => route.fulfill({
    json: { data: { id: 50, name: 'Владелец персонажа', email: 'owner@example.test' } },
  }));
  await page.goto(origin + '/admin/comments');
  const row = id => page.getByRole('article').filter({ hasText: `Сообщение ${id}` });
  const author = row(2).getByRole('link', { name: 'Лиса', exact: true });
  assert.equal(await row(1).getByRole('link', { name: 'Лиса' }).getAttribute('href'), '/admin/users/72');
  assert.equal(await author.getAttribute('href'), '/admin/users/50');
  await row(3).getByRole('heading', { name: 'Неизвестный' }).waitFor();
  assert.equal(await row(3).getByRole('link', { name: 'Неизвестный' }).count(), 0);

  await author.click();
  await page.waitForURL('**/admin/users/50');
  await page.getByText('owner@example.test', { exact: true }).waitFor();
});

test('moderators can combine post, author and status filters and reset the search on mobile', async t => {
  const page = await prepare(t, [
    comment(1),
    comment(2, { is_hidden: true, hidden_reason: 'Реклама' }),
    comment(3, { post_id: 9, guild_id: null, guild_name: null, post_title: null, is_hidden: true }),
    comment(4, { is_hidden: true, is_deleted: true, delete_reason: 'Спам' }),
  ], { width: 360 });
  await page.route('**/api/v1/admin/posts/suggest?*', route => route.fulfill({
    json: [{ id: 7, title: 'План рейда', guild_id: 8, guild_name: 'Север' }],
  }));
  await page.goto(origin + '/admin/comments');
  const row = id => page.getByRole('article').filter({ hasText: `Сообщение ${id}` });
  await row(4).getByText('Удалён', { exact: true }).waitFor();
  assert.equal(await row(4).getByRole('button').count(), 0);
  assert.equal(await row(3).getByRole('link', { name: 'Пост #9' }).getAttribute('href'), '/admin/posts/9');
  assert.equal(await row(3).getByRole('link', { name: 'К обсуждению' }).getAttribute('href'), '/posts/9#comments');
  assert.equal(await row(2).getByRole('link', { name: 'К обсуждению' }).getAttribute('href'), '/guilds/8/posts/7#comments');

  await page.getByRole('button', { name: 'Скрытые', exact: true }).click();
  await page.getByText('Найдено: 2').waitFor();
  const post = page.getByRole('combobox', { name: 'Пост' });
  await post.fill('рейд');
  await page.getByRole('option', { name: /План рейда/ }).waitFor();
  await post.press('ArrowDown');
  await post.press('Enter');
  await page.getByText('Найдено: 1').waitFor();
  await row(2).getByText('Реклама').waitFor();
  await page.getByLabel('Поиск комментариев').fill('Лиса');
  await page.waitForRequest(request => {
    const params = new URL(request.url()).searchParams;
    return params.get('status') === 'hidden' && params.get('post_id') === '7' && params.get('search') === 'Лиса';
  });
  await page.getByLabel('Поиск комментариев').fill('нет совпадений');
  await page.getByText('По вашим фильтрам ничего не найдено').waitFor();
  await page.getByRole('button', { name: 'Показать все комментарии' }).click();
  await page.getByText('Найдено: 4').waitFor();
  assert.equal(await page.getByLabel('Поиск комментариев').inputValue(), '');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
});

async function verifyModeration(t, resource, row) {
  const page = await prepare(t, [row], { resource });
  const endpoint = `**/api/v1/admin/${resource}/1`;
  let attempts = 0;
  await page.route(endpoint + '/hide', route => {
    const { reason } = route.request().postDataJSON();
    assert.equal(reason, 'Оффтоп');
    if (++attempts === 1) {
      return route.fulfill({ status: 422, json: { message: 'Уточните причину' } });
    }
    Object.assign(row, { is_hidden: true, hidden_reason: reason });
    return route.fulfill({ json: row });
  });
  await page.route(endpoint + '/unhide', route => {
    Object.assign(row, { is_hidden: false, hidden_reason: null });
    return route.fulfill({ json: row });
  });
  await page.route(endpoint, route => {
    assert.equal(route.request().method(), 'DELETE');
    assert.equal(route.request().postDataJSON().reason, 'Спам');
    Object.assign(row, { is_deleted: true, delete_reason: 'Спам' });
    return route.fulfill({ json: { message: 'Удалён' } });
  });

  await page.goto(`${origin}/admin/${resource}`);
  const article = page.getByRole('article');
  await article.getByRole('button', { name: 'Скрыть' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(row.body).waitFor();
  const hide = dialog.getByRole('button', { name: 'Скрыть', exact: true });
  const reason = dialog.getByLabel('Причина скрытия');
  await reason.fill('   ');
  assert.ok(await hide.isDisabled());
  await reason.fill(' Оффтоп ');
  await hide.click();
  await dialog.getByRole('alert').filter({ hasText: 'Уточните причину' }).waitFor();
  assert.equal(await reason.inputValue(), ' Оффтоп ');
  await hide.click();
  await article.getByText('Скрыт', { exact: true }).waitFor();
  await article.getByText('Оффтоп').waitFor();

  await page.getByRole('button', { name: 'Скрытые', exact: true }).click();
  await article.getByRole('button', { name: 'Показать' }).click();
  await page.getByText('По вашим фильтрам ничего не найдено').waitFor();
  await page.getByRole('button', { name: 'Все', exact: true }).click();
  await article.getByText('Опубликован').waitFor();

  await article.getByRole('button', { name: 'Удалить' }).click();
  assert.ok(await dialog.getByRole('button', { name: 'Удалить' }).isDisabled());
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await article.getByRole('button', { name: 'Удалить' }).click();
  await dialog.getByLabel('Причина удаления').fill('Спам');
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await article.getByText('Спам').waitFor();
  await article.getByText('Удалён', { exact: true }).waitFor();
  assert.equal(await article.getByRole('button', { name: /Скрыть|Показать|Удалить/ }).count(), 0);
}

test('hiding and deleting require a reason and showing restores a hidden post comment', t =>
  verifyModeration(t, 'comments', comment(1)));

test('hiding and deleting require a reason and showing restores a hidden application comment', t =>
  verifyModeration(t, 'application-comments', applicationComment(1)));

test('application moderation supports combined filters, valid application numbers and author navigation on mobile', async t => {
  const page = await prepare(t, [
    applicationComment(1),
    applicationComment(2, { application_id: 25, is_hidden: true, author_name: 'Лиса', user_id: 72 }),
    applicationComment(3, { application_id: 25, is_hidden: true, author_name: 'Сокол' }),
    applicationComment(4, { is_hidden: true, is_deleted: true, user_id: null, author_name: 'Пользователь' }),
  ], { resource: 'application-comments', permissions: [], width: 360 });
  await page.route('**/api/v1/users/72', route => route.fulfill({
    json: { data: { id: 72, name: 'Аккаунт автора', email: 'account@example.test' } },
  }));
  await page.goto(origin + '/admin/application-comments');
  await page.getByText('Найдено: 4').waitFor();
  const row = id => page.getByRole('article').filter({ hasText: `Сообщение ${id}` });
  const number = page.getByLabel('Номер заявки');
  assert.equal(await row(4).getByRole('link', { name: 'Пользователь' }).count(), 0);
  await row(4).getByText('Удалён', { exact: true }).waitFor();
  await number.fill('-1');
  await page.getByRole('alert').filter({ hasText: 'Введите целый номер заявки больше нуля.' }).waitFor();
  assert.equal(await page.getByRole('article').count(), 0);
  await number.fill('999');
  await page.getByText('По вашим фильтрам ничего не найдено').waitFor();
  await page.getByRole('button', { name: 'Показать все комментарии' }).click();
  await row(2).getByRole('button', { name: 'Только эта заявка' }).click();
  assert.equal(await number.inputValue(), '25');
  await page.getByRole('button', { name: 'Скрытые', exact: true }).click();
  const request = page.waitForRequest(req => {
    const query = new URL(req.url()).searchParams;
    return query.get('search') === 'Лиса' && query.get('application_id') === '25' && query.get('status') === 'hidden';
  });
  await page.getByLabel('Поиск комментариев').fill('Лиса');
  await request;
  await page.getByText('Найдено: 1').waitFor();
  const article = page.getByRole('article');
  assert.equal(await article.getByRole('button').count(), 0);
  assert.equal(await article.getByRole('link', { name: 'Заявка №25' }).getAttribute('href'), '/guilds/8/applications/list/25');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await article.getByRole('link', { name: 'Лиса' }).click();
  await page.waitForURL('**/admin/users/72');
  await page.getByText('account@example.test', { exact: true }).waitFor();
});

test('removing the last match on page two returns to the preceding page', async t => {
  const rows = Array.from({ length: 21 }, (_, index) => comment(index + 1, { is_hidden: true }));
  const page = await prepare(t, rows, { permissions: ['skryvat-kommentarii'] });
  await page.route('**/api/v1/admin/comments/21/unhide', route => {
    rows[20].is_hidden = false;
    return route.fulfill({ json: rows[20] });
  });
  await page.goto(origin + '/admin/comments');
  await page.getByRole('button', { name: 'Скрытые', exact: true }).click();
  await page.getByRole('button', { name: 'Далее' }).click();
  await page.getByText('Страница 2 из 2').waitFor();
  const last = page.getByRole('article');
  assert.equal(await last.getByRole('button', { name: 'Удалить' }).count(), 0);
  await last.getByRole('button', { name: 'Показать' }).click();
  await page.getByText('Найдено: 20').waitFor();
  assert.equal(await page.getByRole('article').count(), 20);
  assert.equal(await page.getByRole('navigation', { name: 'Страницы комментариев' }).count(), 0);
});

test('read-only admins can retry list errors without seeing moderation controls', async t => {
  const page = await prepare(t, [comment(1)], { permissions: [] });
  await page.route('**/api/v1/admin/comments?*', route => route.fulfill({
    status: 503,
    json: { message: 'Сервис временно недоступен' },
  }), { times: 1 });
  await page.goto(origin + '/admin/comments');
  await page.getByRole('alert').filter({ hasText: 'Сервис временно недоступен' }).waitFor();
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await page.getByRole('article').getByText('Сообщение 1').waitFor();
  assert.equal(await page.getByRole('article').getByRole('button').count(), 0);
});

test('a late response cannot replace the results of a newer status filter', async t => {
  const page = await prepare(t, [comment(1), comment(2, { is_hidden: true })]);
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  await page.route('**/api/v1/admin/comments?*status=visible*', async route => {
    await delayed;
    await route.fulfill({
      json: {
        data: [comment(1)],
        meta: { current_page: 1, total: 1, per_page: 20, last_page: 1 },
      },
    });
  });
  await page.goto(origin + '/admin/comments');
  await page.getByText('Найдено: 2').waitFor();
  const requested = page.waitForRequest('**/api/v1/admin/comments?*status=visible*');
  await page.getByRole('button', { name: 'Опубликованные', exact: true }).click();
  await requested;
  await page.getByRole('button', { name: 'Скрытые', exact: true }).click();
  const article = page.getByRole('article');
  await article.getByText('Сообщение 2').waitFor();
  const responded = page.waitForResponse('**/api/v1/admin/comments?*status=visible*');
  release();
  await (await responded).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await article.count(), 1);
  assert.ok(await article.getByText('Сообщение 2').isVisible());
});
