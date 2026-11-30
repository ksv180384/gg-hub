import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

for (const width of [1280, 320]) {
  test('landing guest can navigate and switch theme from the header at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Главный экран' }).waitFor();

    const header = page.getByRole('banner');
    await header.getByRole('link', { name: 'GG-HUB' }).waitFor();
    const login = header.getByRole('link', { name: 'Войти' });
    assert.equal(await login.innerText(), '');
    const loginUrl = new URL(await login.getAttribute('href'), origin);
    assert.equal(loginUrl.pathname, '/login');
    assert.equal(loginUrl.searchParams.get('redirect'), '/');
    await header.getByRole('button', { name: 'Тема оформления' }).click();
    await page.getByRole('menuitem', { name: 'Тёмная тема' }).click();
    await page.getByRole('menu').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    await page.reload();
    await header.getByRole('button', { name: 'Тема оформления' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')));

    await page.evaluate(() => window.scrollTo(0, 500));
    assert.ok(Math.abs((await header.boundingBox()).y) < 1);
    const nav = width < 768
      ? page.getByRole('dialog', { name: 'Меню' })
      : header.getByRole('navigation', { name: 'Основная навигация' });
    if (width < 768) await header.getByRole('button', { name: 'Открыть меню' }).click();
    assert.equal(await nav.getByRole('link', { name: 'Главная' }).getAttribute('aria-current'), 'page');
    assert.ok((await nav.getByRole('link', { name: 'Игры' }).getAttribute('href')).endsWith('/games'));
    await nav.getByRole('link', { name: 'Гильдии' }).click();
    await page.waitForURL('**/guilds');
  });
}

test('mobile guild directory keeps the same top bar while restoring the session on reload', { timeout: 30000 }, async t => {
  const page = await sitePage(t, { width: 375, member: true, hasTouch: true });
  await page.goto(origin + '/guilds');

  const banner = page.getByRole('banner');
  const account = banner.getByRole('button', { name: 'Меню пользователя' });
  const menu = banner.getByRole('button', { name: 'Открыть меню' });
  const loading = page.getByRole('status', { name: 'Загрузка пользователя' });
  const logo = page.getByRole('link', { name: 'GG-HUB', exact: true }).locator('svg');
  const main = page.getByRole('main');
  await account.waitFor();
  const logoBeforeReload = await logo.boundingBox();
  const mainTopBeforeReload = (await main.boundingBox()).y;

  let captureUserRequest;
  const pendingUserRequest = new Promise(resolve => {
    captureUserRequest = resolve;
  });
  await page.route('**/api/v1/user', captureUserRequest);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const userRequest = await pendingUserRequest;
  await logo.waitFor();
  const loadingState = {
    logo: await logo.boundingBox(),
    mainTop: (await main.boundingBox()).y,
    showsMenu: await menu.isVisible(),
    showsSpinner: await loading.isVisible(),
  };

  await userRequest.fulfill({ json: {
    id: 9,
    name: 'Участник',
    email: 'member@example.test',
    theme_preference: 'dark',
    guild_ids: [8],
  } });
  await account.waitFor();
  assert.deepEqual(loadingState, {
    logo: logoBeforeReload,
    mainTop: mainTopBeforeReload,
    showsMenu: false,
    showsSpinner: false,
  });
  assert.deepEqual(await logo.boundingBox(), logoBeforeReload);
  assert.equal((await main.boundingBox()).y, mainTopBeforeReload);
  const bannerBounds = await banner.boundingBox();
  assert.equal(bannerBounds.y + bannerBounds.height, page.viewportSize().height);

  await menu.tap();
  const drawer = page.getByRole('dialog', { name: 'Меню' });
  const guildsLink = drawer.getByRole('link', { name: 'Гильдии', exact: true });
  assert.equal(await guildsLink.getAttribute('aria-current'), 'page');
});

test('account menu fits a small screen and exposes game links only in a game', async t => {
  for (const mode of ['main', 'game']) {
    const page = await sitePage(t, { mode, member: true, width: 320 });
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto(origin);
    const trigger = page.getByRole('button', { name: 'Меню пользователя' });
    const triggerBounds = await trigger.boundingBox();
    await trigger.click();
    const menu = page.getByRole('menu');
    await menu.getByText('member@example.test').waitFor();
    const party = menu.getByRole('menuitem', { name: 'Мои КП' });
    assert.equal(await party.count(), mode === 'game' ? 1 : 0);
    assert.equal(await menu.getByRole('menuitem', { name: 'Мои персонажи' }).getAttribute('href'), '/my-characters');
    const bounds = await menu.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 480);
    assert.ok(bounds.y + bounds.height <= triggerBounds.y);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate(el => el === document.activeElement));
    await trigger.press('Enter');
    await menu.getByRole('menuitem', { name: 'Мои посты' }).click();
    await page.waitForURL('**/my-posts');
    await menu.waitFor({ state: 'hidden' });
  }
});

test('account theme rolls back on error and persists on retry from the avatar menu', async t => {
  const page = await sitePage(t, { member: true });
  const user = { id: 9, name: 'Астра', email: 'astra@example.test', theme_preference: 'dark' };
  const writes = [];
  await page.route('**/api/v1/user', async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: user });
    const form = await new Response(request.postDataBuffer(), {
      headers: { 'Content-Type': request.headers()['content-type'] },
    }).formData();
    writes.push(form.get('theme_preference'));
    if (writes.length === 1) {
      return route.fulfill({ status: 422, json: { message: 'Тема не сохранена.' } });
    }
    user.theme_preference = form.get('theme_preference');
    return route.fulfill({ json: user });
  });
  await page.goto(origin);
  const trigger = page.getByRole('button', { name: 'Меню пользователя' });
  await trigger.click();
  const menu = page.getByRole('menu');
  const light = menu.getByRole('menuitem', { name: 'Светлая тема' });
  await light.click();
  await menu.getByRole('alert').getByText('Тема не сохранена.').waitFor();
  assert.equal(await menu.getByRole('menuitem', { name: 'Тёмная тема' }).getAttribute('aria-current'), 'true');
  await light.click();
  await menu.getByRole('alert').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
  await page.reload();
  await trigger.click();
  assert.equal(await light.getAttribute('aria-current'), 'true');
  assert.deepEqual(writes, ['light', 'light']);
  await menu.getByRole('menuitem', { name: 'Выйти' }).click();
  await page.waitForURL('**/login');
});
