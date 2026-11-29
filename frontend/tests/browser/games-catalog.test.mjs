import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const games = [
  { id: 4, name: 'Throne and Liberty', slug: 'tl', image_preview: '/assets/images/1.webp', is_active: true },
  { id: 5, name: 'Aion 2', slug: 'aion2', image_preview: '/assets/images/2.webp', is_active: true },
];

test('guests and members can open each game from its full row with the original cover', async t => {
  for (const [index, width] of [1400, 390].entries()) {
    const page = await sitePage(t, { mode: 'main', width, member: index === 1 });
    await page.route('**/api/v1/games/catalog', route => route.fulfill({ json: { data: games } }));
    await page.goto(origin + '/games');
    const list = page.getByRole('list', { name: 'Игровые сообщества' });
    await list.waitFor();
    const links = list.getByRole('link');
    assert.equal(await links.count(), games.length);
    for (const [position, game] of games.entries()) {
      const link = links.nth(position);
      await link.getByRole('heading', { name: game.name, exact: true }).waitFor();
      const destination = new URL(await link.getAttribute('href'));
      assert.ok(destination.hostname.startsWith(game.slug + '.'));
      assert.ok(await link.getByText(destination.host, { exact: true }).isVisible());
      const cover = link.locator('img');
      assert.equal(await cover.getAttribute('src'), game.image_preview);
      await cover.evaluate(img => img.decode());
      assert.equal(await cover.evaluate(img => getComputedStyle(img).objectFit), 'contain');
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const chosen = list.getByRole('link', { name: games[index].name, exact: true });
    const url = new URL(await chosen.getAttribute('href'));
    await page.route(url.origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
    if (index === 0) {
      await chosen.focus();
      await page.keyboard.press('Enter');
    } else {
      await chosen.click();
    }
    await page.waitForURL(url.origin + '/');
  }
});

test('failed and missing covers keep a usable link and long names fit a small viewport', async t => {
  const page = await sitePage(t, { mode: 'main', width: 320 });
  const name = 'ОченьДлинноеНазваниеИгры'.repeat(4);
  await page.route('**/api/v1/games/catalog', route => route.fulfill({ json: { data: [
    { ...games[0], image_preview: '/missing-cover.webp' },
    { ...games[1], name, image_preview: null },
  ] } }));
  await page.route('**/missing-cover.webp', route => route.fulfill({ status: 404 }));
  await page.goto(origin + '/games');
  const list = page.getByRole('list', { name: 'Игровые сообщества' });
  const first = list.getByRole('link', { name: 'Throne and Liberty', exact: true });
  await first.getByText('TA', { exact: true }).waitFor();
  assert.equal(await first.locator('img').count(), 0);
  assert.ok(await list.getByRole('link', { name, exact: true }).isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('catalog distinguishes loading, errors and a successfully loaded empty list', async t => {
  const page = await sitePage(t, { mode: 'main' });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let requests = 0;
  await page.route('**/api/v1/games/catalog', async route => {
    requests++;
    if (requests === 1) {
      await pending;
      return route.fulfill({ status: 503, json: { message: 'Service unavailable' } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/games', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  await main.getByRole('status').getByText('Загрузка игр…').waitFor();
  const empty = main.getByText('В каталоге пока нет игр.');
  assert.equal(await empty.count(), 0);
  release();
  await main.getByRole('alert').waitFor();
  assert.equal(await empty.count(), 0);
  await main.getByRole('button', { name: 'Попробовать снова' }).click();
  await empty.waitFor();
  assert.equal(await main.getByRole('alert').count(), 0);
  assert.equal(requests, 2);
});

test('returning to the catalog reuses the loaded game list', async t => {
  const page = await sitePage(t, { mode: 'main' });
  let requests = 0;
  await page.route('**/api/v1/games/catalog', route => {
    requests++;
    return route.fulfill({ json: { data: games } });
  });
  await page.goto(origin + '/games');
  const list = page.getByRole('list', { name: 'Игровые сообщества' });
  await list.getByRole('link', { name: 'Aion 2', exact: true }).waitFor();
  await page.getByRole('banner').getByRole('link', { name: 'Гильдии', exact: true }).click();
  await page.waitForURL('**/guilds');
  await page.goBack();
  await list.waitFor();
  assert.equal(await list.getByRole('link').count(), games.length);
  assert.equal(requests, 1);
});
