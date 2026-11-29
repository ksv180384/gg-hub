import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const mainCharacter = {
  id: 41,
  name: 'Астра',
  avatar_url: '/assets/images/1.webp',
  is_main: true,
  guild: { id: 8, name: 'Север' },
  localization: { id: 1, name: 'Европа' },
  server: { id: 10, name: 'Starfall' },
  game_classes: [{ id: 5, name: 'Mage', name_ru: 'Маг' }],
  tags: [{ id: 3, name: 'Рейды', slug: 'raids' }],
};
const secondCharacter = { id: 42, name: 'Лин', is_main: false, guild: null };
const personalApi = '**/api/v1/characters?game_id=4';

test('personal cards use the home layout, show the main character first and link to profile, guild and editing', async t => {
  for (const [width, theme] of [[1400, 'dark'], [390, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, guild_ids: [8],
    } }));
    await page.route(personalApi, route => route.fulfill({ json: { data: [secondCharacter, mainCharacter] } }));
    await page.route('**/api/v1/games/4/characters/41', route => route.fulfill({ json: mainCharacter }));
    await page.route('**/api/v1/characters/42', route => route.fulfill({ json: { data: secondCharacter } }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');

    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = element => element.evaluate(el => {
      const style = getComputedStyle(el);
      return [el.clientWidth, style.backgroundColor, style.color, style.borderColor];
    });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;

    await page.goto(origin + '/my-characters');
    const main = page.getByRole('main');
    const cards = main.getByRole('article');
    const first = main.getByRole('article', { name: 'Астра' });
    const second = main.getByRole('article', { name: 'Лин' });
    await first.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      await menu.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    assert.deepEqual(await cards.getByRole('heading', { level: 2 }).allTextContents(), ['Астра', 'Лин']);
    assert.equal(await first.locator('img').first().getAttribute('src'), mainCharacter.avatar_url);
    for (const value of ['Основной', 'Маг', 'Европа', 'Starfall', 'Рейды']) {
      assert.ok(await first.getByText(value, { exact: true }).isVisible());
    }
    assert.ok(await second.getByText('ЛИ', { exact: true }).isVisible());
    assert.equal(await second.getByText('Основной').count(), 0);
    assert.equal(await first.getByRole('link', { name: 'Гильдия Север' }).getAttribute('href'), '/guilds/8/info');
    assert.equal(await main.getByRole('link', { name: 'Добавить персонажа' }).getAttribute('href'), '/my-characters/create');
    const firstBox = await first.boundingBox();
    const secondBox = await second.boundingBox();
    assert.equal(firstBox.y === secondBox.y, width > 768);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width > 768) {
      await first.getByRole('link', { name: 'Астра', exact: true }).focus();
      await page.keyboard.press('Enter');
      await main.getByRole('heading', { name: 'Астра', level: 1 }).waitFor();
      await main.getByRole('link', { name: 'Ваши персонажи' }).click();
      await first.waitFor();
    } else {
      await second.getByRole('link', { name: 'Редактировать' }).click();
      await page.waitForURL('**/my-characters/42/edit');
    }
  }
});

test('deletion names the selected character, can be cancelled, and removes only that card after a successful response', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  await page.route(personalApi, route => route.fulfill({ json: { data: [mainCharacter, secondCharacter] } }));
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const deleted = [];
  await page.route('**/api/v1/characters/42', async route => {
    deleted.push(route.request().method());
    await pending;
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + '/my-characters');
  const first = page.getByRole('article', { name: 'Астра' });
  const second = page.getByRole('article', { name: 'Лин' });
  const remove = second.getByRole('button', { name: 'Удалить персонажа «Лин»' });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Удалить персонажа?' });
  await dialog.getByText('Лин', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(deleted, []);
  assert.ok(await second.isVisible());

  await remove.click();
  const request = page.waitForRequest(req => req.method() === 'DELETE');
  await dialog.getByRole('button', { name: 'Удалить персонажа' }).click();
  await request;
  assert.ok(await dialog.getByRole('button', { name: 'Отмена' }).isDisabled());
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible());
  release();
  await dialog.waitFor({ state: 'hidden' });
  await second.waitFor({ state: 'detached' });
  assert.ok(await first.isVisible());
  assert.equal(await page.getByRole('main').getByRole('status').locator('strong').innerText(), '1');
  assert.deepEqual(deleted, ['DELETE']);
});

test('guild membership rejection is shown inside the dialog and keeps the character', async t => {
  const page = await sitePage(t, { member: true });
  const message = 'Нельзя удалить персонажа: он состоит в гильдии. Сначала выйдите из гильдии.';
  await page.route(personalApi, route => route.fulfill({ json: { data: [mainCharacter] } }));
  await page.route('**/api/v1/characters/41', route => route.fulfill({ status: 422, json: { message } }));
  await page.goto(origin + '/my-characters');
  const character = page.getByRole('article', { name: 'Астра' });
  await character.getByRole('button', { name: /Удалить/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Удалить персонажа?' });
  await dialog.getByRole('button', { name: 'Удалить персонажа' }).click();
  await dialog.getByRole('alert').getByText(message).waitFor();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await character.waitFor();
  await character.getByRole('button', { name: /Удалить/ }).click();
  assert.equal(await dialog.getByRole('alert').count(), 0);
});

test('loading, failure and an empty list are distinct and a first character can be added', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let requests = 0;
  await page.route(personalApi, async route => {
    requests++;
    if (requests === 1) {
      await pending;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/my-characters', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  await main.getByRole('status').getByText('Загрузка персонажей…').waitFor({ state: 'attached' });
  const empty = main.getByText('У вас пока нет персонажей в этой игре.');
  assert.equal(await empty.count(), 0);
  release();
  await main.getByRole('alert').waitFor();
  assert.equal(await empty.count(), 0);
  await main.getByRole('button', { name: 'Повторить' }).click();
  await empty.waitFor();
  await main.getByRole('link', { name: 'Добавить персонажа' }).click();
  await page.waitForURL('**/my-characters/create');
  assert.equal(requests, 2);
});

test('guests can return through sign-in and the main domain opens the personal list of the chosen game', async t => {
  const guest = await sitePage(t);
  let personalRequests = 0;
  guest.on('request', req => {
    if (new URL(req.url()).pathname === '/api/v1/characters') personalRequests++;
  });
  await guest.goto(origin + '/my-characters');
  const main = guest.getByRole('main');
  await main.getByText('Войдите, чтобы увидеть своих персонажей.').waitFor();
  assert.equal(await main.getByRole('link', { name: 'Добавить персонажа' }).count(), 0);
  await main.getByRole('link', { name: 'Войти' }).click();
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/my-characters');
  assert.equal(personalRequests, 0);

  const page = await sitePage(t, { mode: 'main', member: true, width: 390 });
  await page.route('**/api/v1/games/catalog', route => route.fulfill({ json: { data: [
    { id: 5, name: 'Aion 2', slug: 'aion2', image_preview: '/assets/images/2.webp' },
  ] } }));
  await page.goto(origin + '/my-characters');
  await page.getByRole('heading', { level: 1, name: 'Ваши персонажи' }).waitFor();
  const game = page.getByRole('link', { name: 'Aion 2', exact: true });
  const url = new URL(await game.getAttribute('href'));
  assert.ok(url.hostname.startsWith('aion2.'));
  assert.equal(url.pathname, '/my-characters');
  assert.equal(await game.locator('img').getAttribute('src'), '/assets/images/2.webp');
  await page.route(url.href, route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
  await game.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(url.href);
});
