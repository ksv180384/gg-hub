import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/roles';
const api = '**/api/v1/guilds/8';
const add = 'dobavliat-rol';
const edit = 'izmeniat-prava-roli';
const remove = 'udaliat-rol';
const guild = { id: 8, name: 'Северный ветер', logo_card_url: '/assets/images/1.webp' };
const permissions = [
  { id: 12, name: 'Создавать события', description: 'Добавление событий в календарь.' },
  { id: 13, name: 'Удалять события' },
];
const roles = [
  { id: 1, name: 'Лидер', slug: 'leader', permissions: [] },
  { id: 2, name: 'Новичок', slug: 'novice', permissions: [] },
  { id: 3, name: 'Офицер', slug: 'officer', permissions: [permissions[0]] },
];

async function setup(page, rights, { logo = true, initialRoles = roles } = {}) {
  await page.route('**/api/v1/user/guilds?*', route => route.fulfill({
    json: { data: [{ ...guild, can_access_roles: true }] },
  }));
  await page.route(api + '/settings', route => route.fulfill({
    json: { data: { ...guild, logo_card_url: logo ? guild.logo_card_url : null } },
  }));
  await page.route(api + '/roles', route => route.fulfill({
    json: { data: initialRoles, my_permission_slugs: rights },
  }));
  await page.route(api + '/permission-groups', route => route.fulfill({
    json: { data: [{ id: 4, name: 'События', permissions }] },
  }));
}

test('roles use the home shell, link to the guild and keep pending changes on the correct role', async t => {
  const page = await sitePage(t, { member: true, width: 1440 });
  await setup(page, [edit, remove]);
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  const shell = () => Promise.all([page.getByRole('banner'), sidebar].map(locator =>
    locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor, getComputedStyle(el).color]),
  ));
  await page.goto(origin);
  const rolesLink = sidebar.getByRole('link', { name: 'Роли и права', exact: true });
  await rolesLink.waitFor();
  const home = await shell();
  await rolesLink.click();

  const region = page.getByRole('region', { name: 'Роли и права', exact: true });
  const identity = region.getByRole('link', { name: 'О гильдии «Северный ветер»' });
  const logo = identity.locator('img');
  await logo.waitFor();
  await identity.getByText(guild.name, { exact: true }).waitFor();
  assert.equal(await logo.getAttribute('src'), guild.logo_card_url);
  assert.equal(await identity.getAttribute('href'), '/guilds/8/info');
  assert.ok(await identity.evaluate(el =>
    Math.abs(el.closest('header').getBoundingClientRect().right - el.getBoundingClientRect().right) < 1,
  ));
  assert.deepEqual(await shell(), home);

  const box = name => region.getByRole('checkbox', { name, exact: true });
  const choose = name => region.getByRole('button', { name, exact: true }).click();
  const group = region.getByRole('region', { name: 'События' });
  for (const permission of permissions) {
    assert.ok(await box(permission.name).isChecked());
    assert.ok(await box(permission.name).isDisabled());
  }
  assert.equal(await region.getByRole('button', { name: 'Добавить роль' }).count(), 0);
  assert.equal(await region.getByRole('button', { name: 'Удалить роль' }).count(), 0);
  await choose('Новичок');
  assert.equal(await region.getByRole('button', { name: 'Удалить роль' }).count(), 0);
  await choose('Офицер');
  await region.getByText(permissions[0].description).waitFor();
  await group.getByText('1 из 2', { exact: false }).waitFor();

  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const writes = [];
  await page.route(api + '/roles/3/permissions', async route => {
    assert.equal(route.request().method(), 'PUT');
    writes.push(route.request().postDataJSON().permission_ids);
    await delayed;
    return route.fulfill({ json: { data: { ...roles[2], permissions } } });
  });
  await box('Удалять события').click();
  await region.getByText('Сохранение прав…').waitFor();
  assert.ok(await box('Создавать события').isDisabled());
  await choose('Новичок');
  const updated = page.waitForResponse(response => response.url().endsWith('/roles/3/permissions'));
  release();
  await (await updated).finished();
  assert.equal(await box('Удалять события').isChecked(), false);
  await region.getByRole('heading', { name: 'Новичок' }).waitFor();
  await choose('Офицер');
  await group.getByText('2 из 2', { exact: false }).waitFor();
  assert.ok(await box('Удалять события').isChecked());
  assert.deepEqual(writes, [[12, 13]]);
  await identity.click();
  await page.waitForURL('**/guilds/8/info');
});

test('creation validates the name, selects the new role, and deletion requires confirmation', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page, [add, remove]);
  const names = [];
  const created = { id: 5, name: 'Разведчик', slug: 'scout', permissions: [] };
  await page.route(api + '/roles', route => {
    if (route.request().method() !== 'POST') return route.fallback();
    names.push(route.request().postDataJSON().name);
    if (names.length === 1) {
      return route.fulfill({ status: 422, json: { message: 'Роль с таким названием уже есть.' } });
    }
    return route.fulfill({ status: 201, json: { data: created } });
  });
  let deletions = 0;
  await page.route(api + '/roles/5', route => {
    assert.equal(route.request().method(), 'DELETE');
    deletions++;
    return route.fulfill({ json: { message: 'Роль удалена.' } });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Добавить роль' }).click();
  const form = page.getByRole('dialog', { name: 'Новая роль' });
  const input = form.getByLabel('Название роли');
  const submit = form.getByRole('button', { name: 'Создать роль' });
  await input.fill('  ');
  assert.ok(await submit.isDisabled());
  await input.fill('Лидер');
  await submit.click();
  await form.getByRole('alert').getByText('Роль с таким названием уже есть.').waitFor();
  await input.fill('  Разведчик  ');
  await input.press('Enter');
  await page.getByRole('heading', { name: created.name }).waitFor();
  assert.deepEqual(names, ['Лидер', created.name]);
  assert.ok(await page.getByRole('checkbox', { name: 'Создавать события' }).isDisabled());

  const deleteButton = page.getByRole('button', { name: 'Удалить роль', exact: true });
  await deleteButton.click();
  const confirm = page.getByRole('dialog', { name: 'Удалить роль?' });
  await confirm.getByText(/«Разведчик»/).waitFor();
  await confirm.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(deletions, 0);
  await deleteButton.click();
  await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('heading', { name: 'Лидер', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: created.name, exact: true }).count(), 0);
  assert.equal(deletions, 1);
});

test('mobile viewers can inspect roles with the shared selector and see guild initials without a logo', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  await setup(page, ['meniat-izieniat-polzovateliu-rol'], { logo: false });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: { id: 9, name: 'Луна', email: 'luna@example.test', guild_ids: [8], theme_preference: 'light' },
  }));
  await page.goto(origin + path);
  const region = page.getByRole('region', { name: 'Роли и права', exact: true });
  const identity = region.getByRole('link', { name: 'О гильдии «Северный ветер»' });
  await identity.getByText('СВ').waitFor();
  const title = await region.getByRole('heading', { level: 1 }).boundingBox();
  const link = await identity.boundingBox();
  assert.ok(link.x >= title.x + title.width && link.y < title.y + title.height);
  await region.getByRole('combobox', { name: 'Выберите роль' }).click();
  await page.getByRole('option', { name: 'Офицер' }).click();
  await region.getByRole('heading', { name: 'Офицер' }).waitFor();
  await region.getByText('Права доступны для просмотра.').waitFor();
  assert.ok(await region.getByRole('checkbox', { name: 'Создавать события' }).isChecked());
  assert.ok(await region.getByRole('checkbox', { name: 'Удалять события' }).isDisabled());
  assert.equal(await region.getByRole('button', { name: /Добавить роль|Удалить роль/ }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('a failed permission update retains the saved value and can be retried', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page, [edit]);
  let attempts = 0;
  await page.route(api + '/roles/3/permissions', route => {
    assert.deepEqual(route.request().postDataJSON().permission_ids, []);
    if (++attempts === 1) return route.fulfill({ status: 503, json: { message: 'Ошибка сохранения' } });
    return route.fulfill({ json: { data: { ...roles[2], permissions: [] } } });
  });
  await page.goto(origin + path);
  await page.getByRole('button', { name: 'Офицер', exact: true }).click();
  const checkbox = page.getByRole('checkbox', { name: 'Создавать события' });
  await checkbox.click();
  await page.getByRole('alert').getByText('Ошибка сохранения').waitFor();
  assert.ok(await checkbox.isChecked());
  await checkbox.click();
  await page.getByText('0 из 2', { exact: false }).waitFor();
  assert.equal(await checkbox.isChecked(), false);
  assert.equal(await page.getByRole('alert').count(), 0);
});

test('empty roles after a load retry and denial of access are handled separately', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page, [add], { initialRoles: [] });
  await page.route(api + '/roles', route => route.fulfill({
    status: 503, json: { message: 'Роли временно недоступны' },
  }), { times: 1 });
  await page.goto(origin + path);
  await page.getByRole('alert').getByText('Роли временно недоступны').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('В гильдии пока нет ролей.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Добавить роль' }).isVisible());
  await page.route(api + '/roles', route => route.fulfill({ status: 403, json: { message: 'Нет доступа' } }));
  await page.reload();
  await page.waitForURL('**/guilds/8/settings');
  assert.equal(await page.getByRole('button', { name: 'Добавить роль' }).count(), 0);
});
