import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const users = [
  {
    id: 1,
    name: 'Алёна',
    email: 'alena@example.test',
    created_at: '2026-01-01T10:00:00Z',
    last_activity_at: '2026-12-01T12:15:00Z',
    characters_count: 12,
    roles: [{ id: 1, name: 'Модератор', slug: 'moderator' }],
    banned_at: null,
  },
  {
    id: 2,
    name: 'Борис',
    email: 'boris@example.test',
    created_at: '2026-01-02T10:00:00Z',
    last_activity_at: null,
    characters_count: 0,
    roles: [],
    banned_at: '2026-01-03T10:00:00Z',
  },
  {
    id: 3,
    name: 'Вера',
    email: 'vera@example.test',
    created_at: '2026-01-03T10:00:00Z',
    last_activity_at: '2026-12-02T12:15:00Z',
    characters_count: 2,
    roles: [],
    banned_at: null,
  },
];

async function openUsers(t, options = {}) {
  const page = await sitePage(t, { mode: 'admin', member: true, ...options });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: {
      user: {
        id: 4,
        name: 'Администратор',
        email: 'admin@example.test',
        permissions: ['admnistrirovanie'],
      },
    },
  }));
  await page.route('**/api/v1/users', route => route.fulfill({ json: { data: users } }));
  await page.goto(origin + '/admin/users');
  await page.getByRole('link', { name: 'Алёна' }).waitFor();
  return page;
}

test('all user fields are reachable on a phone without scrolling the whole page sideways', async t => {
  const page = await openUsers(t, { width: 360, isMobile: true, hasTouch: true });
  const table = page.getByRole('table');
  const row = table.getByRole('row').filter({ hasText: 'Алёна' });
  assert.equal(await table.getByRole('columnheader').count(), 6);
  await row.getByText('alena@example.test', { exact: true }).waitFor();
  await row.getByRole('cell', { name: /01\.01\.2026.*13:00/ }).waitFor();
  await row.getByRole('cell', { name: /01\.12\.2026.*15:15/ }).waitFor();
  const count = row.getByRole('cell').nth(1);
  assert.equal(await count.innerText(), '12');
  const countBounds = await count.boundingBox();
  assert.ok(countBounds && countBounds.x >= 0 && countBounds.x + countBounds.width <= 360);
  await row.getByRole('cell', { name: 'Модератор', exact: true }).waitFor();
  const lastCell = row.getByRole('cell', { name: 'Активен', exact: true });
  await lastCell.scrollIntoViewIfNeeded();
  const bounds = await lastCell.boundingBox();
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 360);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  const empty = table.getByRole('row').filter({ hasText: 'Борис' });
  await empty.getByRole('cell', { name: 'Нет данных' }).waitFor();
  await empty.getByRole('cell', { name: '0', exact: true }).waitFor();
  const profile = row.getByRole('link');
  assert.equal(await profile.getAttribute('href'), '/admin/users/1');
});

test('sorts users numerically by character count and keeps unknown visit dates last', async t => {
  const page = await openUsers(t);
  const table = page.getByRole('table');
  const names = table.getByRole('link');
  const count = table.getByRole('button', { name: 'Персонажи' });
  await count.click();
  assert.deepEqual(await names.allTextContents(), ['Борис', 'Вера', 'Алёна']);
  await count.click();
  assert.deepEqual(await names.allTextContents(), ['Алёна', 'Вера', 'Борис']);

  const visit = table.getByRole('button', { name: 'Последнее посещение' });
  await visit.click();
  assert.deepEqual(await names.allTextContents(), ['Алёна', 'Вера', 'Борис']);
  await visit.click();
  assert.deepEqual(await names.allTextContents(), ['Вера', 'Алёна', 'Борис']);
});
