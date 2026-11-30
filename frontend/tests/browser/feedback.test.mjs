import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

for (const [mode, width] of [['main', 1280], ['game', 320]]) {
  test('a member can contact the administrator from the ' + mode + ' site', async t => {
    const page = await sitePage(t, { member: true, mode, width });
    const requests = [];
    await page.route('**/api/v1/feedback', route => {
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) {
        return route.fulfill({ status: 429, json: { message: 'Too Many Requests' } });
      }
      return route.fulfill({ status: 201, json: { data: { id: 42 } } });
    });
    await page.goto(origin);
    const footer = page.getByRole('contentinfo');
    await footer.getByRole('link', { name: 'Обратная связь' }).waitFor();
    if (mode === 'main') {
      await page.getByRole('button', { name: 'Меню пользователя' }).click();
      await page.getByRole('menuitem', { name: 'Обратная связь' }).click();
    } else {
      await footer.getByRole('link', { name: 'Обратная связь' }).click();
    }

    const input = page.getByRole('textbox', { name: 'Сообщение администратору' });
    const submit = page.getByRole('button', { name: 'Отправить', exact: true });
    await input.fill('   ');
    assert.ok(await submit.isDisabled());
    await input.fill('я'.repeat(4001));
    assert.ok(await submit.isDisabled());
    const draft = '  Предложение по календарю  ';
    await input.fill(draft);
    await submit.click();
    await page.getByRole('alert').getByText(/Попробуйте через минуту/).waitFor();
    assert.equal(await input.inputValue(), draft);
    await submit.click();
    await page.getByText('Обращение №42 отправлено администратору.').waitFor();
    assert.deepEqual(requests, [{ message: draft.trim() }, { message: draft.trim() }]);
    await page.getByRole('button', { name: 'Написать ещё' }).click();
    assert.equal(await input.inputValue(), '');
  });
}

test('a guest following the feedback link is redirected to login', async t => {
  const page = await sitePage(t);
  await page.goto(origin + '/feedback');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/feedback');
});

test('the admin inbox shows authors and keeps earlier messages when a page needs a retry', async t => {
  const page = await sitePage(t, { mode: 'admin', member: true });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: { id: 1, name: 'Администратор', email: 'admin@example.test', permissions: ['admnistrirovanie'] },
  }));
  const cursors = [];
  const item = {
    id: 42,
    created_at: '2026-11-30T09:10:00Z',
    user: { id: 7, name: 'Алёна', email: 'alena@example.test' },
    message: 'Первая строка\n<em>Вторая строка</em>',
  };
  await page.route('**/api/v1/admin/feedback*', route => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    cursors.push(cursor);
    if (!cursor) {
      return route.fulfill({ json: { data: [item], meta: { next_cursor: 'older' } } });
    }
    if (cursors.length === 2) {
      return route.fulfill({ status: 503, json: { message: 'Временно недоступно' } });
    }
    return route.fulfill({
      json: { data: [{ ...item, id: 41, user: null, message: 'Раннее обращение' }], meta: { next_cursor: null } },
    });
  });
  await page.goto(origin + '/profile');
  await page.getByRole('link', { name: 'Обращения', exact: true }).click();
  const list = page.getByRole('list', { name: 'Обращения пользователей' });
  const author = list.getByRole('link', { name: 'Алёна · alena@example.test' });
  await author.waitFor();
  assert.equal(await author.getAttribute('href'), '/admin/users/7');
  assert.ok(await list.getByText('<em>Вторая строка</em>', { exact: false }).isVisible());
  await page.getByRole('button', { name: 'Показать ещё' }).click();
  await page.getByRole('alert').getByText('Временно недоступно').waitFor();
  assert.equal(await list.getByRole('listitem').count(), 1);
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await list.getByText('Аккаунт удалён').waitFor();
  assert.deepEqual(await list.getByRole('heading').allTextContents(), ['Обращение №42', 'Обращение №41']);
  assert.deepEqual(cursors, [null, 'older', 'older']);
  assert.equal(await page.getByRole('button', { name: 'Показать ещё' }).count(), 0);
});
