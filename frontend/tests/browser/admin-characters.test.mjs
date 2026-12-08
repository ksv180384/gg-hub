import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const email = 'long-character-owner-email@community.example.test';

async function openCharacters(t, options = {}) {
  const page = await sitePage(t, {
    mode: 'admin',
    member: true,
    ...options,
  });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: {
      id: 1,
      name: 'Администратор',
      email: 'admin@example.test',
      permissions: ['admnistrirovanie'],
    },
  }));
  await page.route('**/api/v1/admin/characters?*', route => route.fulfill({
    json: {
      data: [
        {
          id: 2,
          name: 'Астра',
          user: { id: 3, email },
          game: { id: 4, name: 'Throne and Liberty' },
          server: { id: 5, name: 'Aurora' },
        },
        {
          id: 6,
          name: 'Тень',
          user: null,
          game: { id: 4, name: 'Throne and Liberty' },
          server: { id: 7, name: 'Sirius' },
        },
      ],
      meta: { current_page: 1, last_page: 1, per_page: 50, total: 2 },
    },
  }));

  await page.goto(origin + '/admin/characters');
  return page;
}

test('only characters with an account open an owner profile', async t => {
  const page = await openCharacters(t);
  const shadow = page.getByRole('row').filter({ hasText: 'Тень' });
  await shadow.getByRole('cell', { name: 'Без аккаунта', exact: true }).waitFor();
  assert.equal(await shadow.getAttribute('tabindex'), null);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await shadow.click();
  assert.equal(new URL(page.url()).pathname, '/admin/characters');

  const ownerLink = page.getByRole('table').getByRole('link', { name: /Астра/ });
  await ownerLink.getByText(email, { exact: true }).waitFor();
  await ownerLink.press('Enter');
  await page.waitForURL('**/admin/users/3');
  assert.deepEqual(errors, []);
});

test('the mobile bottom menu stays reachable while browsing admin characters', async t => {
  const page = await openCharacters(t, {
    width: 360,
    hasTouch: true,
    isMobile: true,
  });
  const table = page.getByRole('table');
  await table.getByText(email, { exact: true }).waitFor();
  await table.getByText('Aurora', { exact: true }).scrollIntoViewIfNeeded();
  const menu = page.getByRole('button', { name: 'Открыть меню' });
  const bounds = await menu.boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
  assert.ok(bounds.y >= height - 80 && bounds.y + bounds.height <= height);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  await menu.tap();
  const drawer = page.getByRole('dialog', { name: 'Меню' });
  const characters = drawer.getByRole('link', { name: 'Персонажи', exact: true });
  assert.equal(await characters.getAttribute('aria-current'), 'page');
  await drawer.getByRole('link', { name: 'Пользователи', exact: true }).tap();
  await page.waitForURL('**/admin/users');
});
