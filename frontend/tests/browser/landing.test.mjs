import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

for (const width of [1440, 390, 320]) {
  test('landing sections and guest actions are usable at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width });
    await page.route('**/api/v1/games/catalog', route => route.fulfill({ json: { data: [
      { id: 9, slug: 'tl', name: 'Throne and Liberty', is_active: true },
      { id: 11, slug: 'aion2', name: 'Aion 2', is_active: true },
      { id: 10, slug: 'old', name: 'Архивная игра', is_active: false },
    ] } }));
    await page.goto(origin);

    const hero = page.getByRole('region', { name: 'Главный экран' });
    const heading = hero.getByRole('heading', { level: 1, name: 'Откройте набор в гильдию и принимайте заявки' });
    await heading.waitFor();
    await hero.getByText(/Разместите гильдию бесплатно и дайте игрокам ссылку на анкету/).waitFor();
    assert.equal(await hero.getByRole('link', { name: 'Разместить гильдию' }).getAttribute('href'), '/register');
    assert.equal(await hero.getByRole('link', { name: 'Найти гильдию' }).getAttribute('href'), '/guilds');
    assert.ok(await heading.evaluate(element => element.scrollWidth <= element.clientWidth));
    if (width <= 390) {
      const buttons = hero.getByRole('link');
      const primary = await buttons.first().boundingBox();
      const secondary = await buttons.last().boundingBox();
      assert.equal(primary.x, secondary.x);
      assert.equal(primary.width, secondary.width);
      assert.ok(primary.y + primary.height <= secondary.y);
    }
    const art = hero.locator('picture img');
    await art.evaluate(img => img.decode());
    assert.ok((await art.evaluate(img => img.currentSrc)).endsWith(
      width < 768 ? '/landing-hero-720.webp' : '/1_2.webp',
    ));
    const games = page.getByRole('navigation', { name: 'Гильдии по играм' });
    for (const [label, slug, id] of [
      ['Гильдии Throne and Liberty', 'tl', 9],
      ['Легионы Aion 2', 'aion2', 11],
    ]) {
      const link = games.getByRole('link', { name: label });
      await link.waitFor();
      const url = new URL(await link.getAttribute('href'), origin);
      assert.equal(url.pathname, '/guilds');
      if (url.origin === new URL(origin).origin) {
        assert.equal(url.searchParams.get('game_id'), String(id));
      } else {
        assert.ok(url.hostname.startsWith(slug + '.'));
      }
    }
    assert.equal(await games.getByText('Архивная игра').count(), 0);

    const players = page.getByRole('region', { name: 'Для игроков' });
    const guilds = page.getByRole('region', { name: 'Для лидеров и офицеров' });
    await players.getByText('Постоянная группа.', { exact: true }).waitFor();
    await players.getByText(/Создайте конст-пати/).waitFor();
    await guilds.getByText('Добыча и ДКП.', { exact: true }).waitFor();
    assert.equal(await players.getByRole('listitem').count(), 3);
    assert.equal(await guilds.getByRole('listitem').count(), 3);
    const playerCard = await players.boundingBox();
    const guildCard = await guilds.boundingBox();
    if (width >= 768) {
      assert.equal(playerCard.y, guildCard.y);
      assert.ok(playerCard.x >= guildCard.x + guildCard.width);
    } else {
      assert.ok(playerCard.y >= guildCard.y + guildCard.height);
    }
    const start = page.getByRole('region', { name: 'Как открыть набор в гильдию' });
    assert.deepEqual(await start.getByRole('heading', { level: 3 }).allInnerTexts(), [
      'Создать аккаунт', 'Выбрать игру', 'Создать гильдию',
    ]);
    assert.deepEqual(await start.getByRole('link').evaluateAll(links => links.map(a => a.pathname)), [
      '/register', '/games', '/guilds/create',
    ]);

    const shadow = page.getByRole('region', { name: 'Перенесите состав гильдии из Excel' });
    await shadow.getByText(/загрузить список из Excel/).waitFor();
    const before = shadow.getByRole('tabpanel', { name: 'До привязки' });
    await before.getByText('Без аккаунта').waitFor();
    const stats = await before.locator('dl').innerText();
    await shadow.getByRole('tab', { name: 'До привязки' }).focus();
    await page.keyboard.press('ArrowRight');
    const after = shadow.getByRole('tabpanel', { name: 'После привязки' });
    await after.getByText('Аккаунт привязан').waitFor();
    assert.equal(await after.locator('dl').innerText(), stats);
    assert.ok(await after.getByRole('heading', { name: 'Астра' }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    const faq = page.getByRole('region', { name: 'Частые вопросы' });
    await faq.getByText('Нужно ли регистрироваться всем участникам гильдии?').click();
    assert.ok(await faq.getByText(/Баланс ДКП и доступная история/).isVisible());
    await faq.getByText(/Другие вопросы/).click();
    await faq.getByText('Как работает гильдейский аукцион?').click();
    assert.ok(await faq.getByText(/Офицер создаёт лот/).isVisible());
  });
}

test('members can choose a game when the game list is unavailable', async t => {
  const page = await sitePage(t, { mode: 'main', member: true });
  await page.route('**/api/v1/games/catalog', route => route.fulfill({ status: 503, json: {} }));
  await page.goto(origin);
  const hero = page.getByRole('region', { name: 'Главный экран' });
  const games = page.getByRole('navigation', { name: 'Гильдии по играм' });
  const start = page.getByRole('region', { name: 'Как открыть набор в гильдию' });
  await start.getByRole('heading', { name: 'Аккаунт создан' }).waitFor();
  assert.equal(await hero.getByRole('link', { name: 'Разместить гильдию' }).getAttribute('href'), '/guilds/create');
  assert.equal(await start.getByRole('link', { name: 'Создать аккаунт' }).count(), 0);
  assert.equal(await start.getByRole('link', { name: 'Выбрать игру' }).getAttribute('href'), '/games');
  const allGames = games.getByRole('link', { name: 'Все игры' });
  await allGames.click();
  await page.waitForURL('**/games');
});

test('navigating from the landing to the directory and back updates the search metadata', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.goto(origin);
  const hero = page.getByRole('region', { name: 'Главный экран' });
  await hero.getByRole('link', { name: 'Найти гильдию' }).click();
  await page.getByRole('heading', { level: 1, name: 'Поиск гильдии по игре и серверу' }).waitFor();
  assert.equal(await page.title(), 'Поиск гильдии в MMORPG по игре и серверу | GG Hub');
  assert.match(await page.locator('meta[name="description"]').getAttribute('content'), /Выберите игру, локализацию и сервер/);
  await page.goBack();
  await hero.waitFor();
  assert.equal(await page.title(), 'Набор в гильдию MMORPG и приём заявок | GG Hub');
});

test('both guest registration links navigate and record the corresponding action', async t => {
  const page = await sitePage(t, { mode: 'main' });
  const clicks = [];
  await page.route('**/api/v1/landing/cta-clicks', async route => {
    clicks.push(route.request().postDataJSON().button);
    await route.fulfill({ status: 201, json: {} });
  });
  for (const label of ['Разместить гильдию', 'Создать аккаунт']) {
    await page.goto(origin);
    const recorded = page.waitForResponse('**/api/v1/landing/cta-clicks');
    await page.getByRole('main').getByRole('link', { name: label, exact: true }).click();
    await recorded;
    await page.waitForURL('**/register');
  }
  assert.deepEqual(clicks, ['start_free', 'create_account']);
});

test('the initial HTML contains the landing content, public links and search metadata without JavaScript', async t => {
  const page = await sitePage(t, { mode: 'main' });
  const context = await page.context().browser().newContext({ javaScriptEnabled: false });
  t.after(() => context.close());
  const reader = await context.newPage();
  const response = await reader.goto(origin + '/?utm_source=test');
  assert.equal(response.status(), 200);
  assert.equal(await reader.getByRole('heading', { level: 1 }).count(), 1);
  for (const name of ['Для игроков', 'Для лидеров и офицеров', 'Перенесите состав гильдии из Excel', 'Как открыть набор в гильдию']) {
    await reader.getByRole('heading', { level: 2, name, exact: true }).waitFor();
  }
  await reader.getByText(/Выберите игру и сервер, включите фильтр/).waitFor();
  await reader.getByText(/Начисляйте очки за посещение/).waitFor();
  const steps = reader.locator('ol').filter({ has: reader.getByRole('link', { name: 'Создать гильдию' }) });
  assert.equal(await steps.getByRole('listitem').count(), 3);
  assert.equal(await steps.getByRole('link', { name: 'Выбрать игру' }).getAttribute('href'), '/games');
  assert.equal(await reader.title(), 'Набор в гильдию MMORPG и приём заявок | GG Hub');
  assert.match(await reader.locator('meta[name="description"]').getAttribute('content'), /настройте анкету/);
  assert.match(await reader.locator('meta[name="robots"]').getAttribute('content'), /\bindex,\s*follow\b/);
  const canonical = await reader.locator('link[rel="canonical"]').getAttribute('href');
  assert.equal(canonical, new URL('/', canonical).href);
  const jsonLd = JSON.parse(await reader.locator('#gg-hub-ld-json').textContent());
  assert.equal(jsonLd['@graph'].find(node => node['@type'] === 'WebPage').url, canonical);
  assert.equal(jsonLd['@graph'].find(node => node['@type'] === 'WebPage').headline,
    await reader.getByRole('heading', { level: 1 }).innerText());
  assert.equal(await reader.getByRole('link', { name: 'Найти гильдию' }).getAttribute('href'), '/guilds');
});
