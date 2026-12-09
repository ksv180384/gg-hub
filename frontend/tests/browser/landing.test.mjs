import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

for (const width of [1440, 768, 390, 320]) {
  test('landing sections and guest actions are usable at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width, hasTouch: width < 768, isMobile: width < 768 });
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
    const findGuild = hero.getByRole('link', { name: 'Найти гильдию' });
    const recruit = hero.getByRole('link', { name: 'Открыть набор' });
    assert.equal(await recruit.getAttribute('href'), '/register');
    assert.equal(await findGuild.getAttribute('href'), '/guilds');
    assert.ok(await heading.evaluate(element => element.scrollWidth <= element.clientWidth));
    const mapLabel = await findGuild.boundingBox();
    const flagLabel = await recruit.boundingBox();
    assert.ok(mapLabel.x >= 0 && mapLabel.x + mapLabel.width < flagLabel.x);
    assert.ok(flagLabel.x + flagLabel.width <= width);
    assert.ok(mapLabel.height >= 44 && flagLabel.height >= 44);
    assert.ok(flagLabel.y + flagLabel.height <= page.viewportSize().height);
    const art = hero.locator('picture img');
    await art.evaluate(img => img.decode());
    assert.ok((await art.evaluate(img => img.currentSrc)).endsWith(
      width < 768 ? '/guild-camp-mobile.webp' : '/guild-camp.webp',
    ));
    const scene = await art.boundingBox();
    for (const [x, y, link] of [[.23, .69, findGuild], [.85, .17, recruit]]) {
      const point = { x: scene.x + x * scene.width, y: scene.y + y * scene.height };
      assert.ok(await link.evaluate((a, p) => a === document.elementFromPoint(p.x, p.y)?.closest('a'), point));
    }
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
  assert.equal(await hero.getByRole('link', { name: 'Открыть набор' }).getAttribute('href'), '/guilds/create');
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
  for (const label of ['Открыть набор', 'Создать аккаунт']) {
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
  const webPage = jsonLd['@graph'].find(node => node['@type'] === 'WebPage');
  assert.equal(webPage.url, canonical);
  assert.equal(webPage.headline, await reader.getByRole('heading', { level: 1 }).innerText());
  const preview = await reader.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(await reader.locator('meta[name="twitter:image"]').getAttribute('content'), preview);
  assert.equal(webPage.primaryImageOfPage.url, preview);
  const imagePreloads = reader.locator('link[rel="preload"][as="image"]');
  assert.deepEqual(await imagePreloads.evaluateAll(links => links.map(link => [link.media, link.getAttribute('href')])), [
    ['(max-width: 767px)', '/assets/images/guild-camp-mobile.webp'],
    ['(min-width: 768px)', '/assets/images/guild-camp.webp'],
  ]);
  assert.equal(await reader.getByRole('link', { name: 'Найти гильдию' }).getAttribute('href'), '/guilds');
  assert.equal(await reader.getByRole('link', { name: 'Открыть набор' }).getAttribute('href'), '/register');
});

test('camp objects respond to pointer and keyboard focus and respect reduced motion', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const camp = page.getByRole('region', { name: 'Главный экран' });
  const map = camp.getByRole('link', { name: 'Найти гильдию' });
  const flag = camp.getByRole('link', { name: 'Открыть набор' });
  await map.hover();
  const scene = camp.locator('.camp-scene');
  const animation = pseudo => scene.evaluate((el, part) => getComputedStyle(el, part).animationName, pseudo);
  assert.match(await animation('::before'), /camp-unroll/);
  await page.mouse.move(0, 0);
  await map.focus();
  await page.keyboard.press('Tab');
  assert.ok(await flag.evaluate(a => a.matches(':focus-visible')));
  assert.match(await animation('::after'), /camp-breeze/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await animation('::after'), 'none');
  assert.equal(await camp.locator('.campfire').isVisible(), false);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/register');
});

for (const width of [1440, 390]) {
  test('WebGL draws changing flames over the hearth at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width });
    await page.addInitScript(() => {
      const draw = WebGLRenderingContext.prototype.drawArrays;
      WebGLRenderingContext.prototype.drawArrays = function (...args) {
        draw.apply(this, args);
        this.canvas.testDrawCount = (this.canvas.testDrawCount || 0) + 1;
        if (this.canvas.testDrawCount !== 1) return;

        const width = this.drawingBufferWidth;
        const height = this.drawingBufferHeight;
        const pixels = new Uint8Array(width * height * 4);
        this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, pixels);
        let rimAlpha = 0;
        let peakAlpha = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const alpha = pixels[(y * width + x) * 4 + 3];
            peakAlpha = Math.max(peakAlpha, alpha);
            if (Math.min(x, width - x - 1) < width * .07 || Math.min(y, height - y - 1) < height * .07) {
              rimAlpha = Math.max(rimAlpha, alpha);
            }
          }
        }
        this.canvas.testCoverage = { rimAlpha, peakAlpha };
      };
    });
    await page.goto(origin);
    const camp = page.getByRole('region', { name: 'Главный экран' });
    const art = camp.locator('picture img');
    const fire = camp.locator('canvas.campfire');
    const bed = camp.locator('.campfire-embers');
    await art.evaluate(img => img.decode());
    const scene = await art.boundingBox();
    const hearth = width < 768 ? { x: .52, y: .57 } : { x: .576, y: .64 };
    const x = scene.x + hearth.x * scene.width;
    const y = scene.y + hearth.y * scene.height;
    const clip = {
      x: Math.floor(x - scene.width * .012),
      y: Math.floor(y - scene.height * .03),
      width: Math.ceil(scene.width * .024),
      height: Math.ceil(scene.height * .06),
    };
    async function hearthPixels() {
      const png = await page.screenshot({ clip });
      return page.evaluate(async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return Array.from(ctx.getImageData(0, 0, image.width, image.height).data);
      }, 'data:image/png;base64,' + png.toString('base64'));
    }
    assert.equal(await fire.isVisible(), false);
    assert.equal(await fire.evaluate(c => c.testDrawCount || 0), 0);
    const still = await hearthPixels();

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await fire.waitFor();
    const coverage = await fire.evaluate(c => c.testCoverage);
    assert.equal(coverage.rimAlpha, 0, 'All four margins must show the original illustration');
    assert.ok(coverage.peakAlpha > 200, 'The same frame must contain visible flames');
    const box = await fire.boundingBox();
    assert.ok(x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
    assert.ok(box.width < scene.width / 4 && box.height < scene.height / 2);
    assert.equal(await fire.evaluate(c => getComputedStyle(c).pointerEvents), 'none');

    // Hide only the animated layer so the test inspects what is actually behind the flames.
    await fire.evaluate(c => c.style.visibility = 'hidden');
    assert.ok(await bed.isVisible());
    const embers = await hearthPixels();
    const countFlamePixels = rgba => rgba.filter((red, i) =>
      i % 4 === 0 && red > 210 && rgba[i + 1] > 135 && red > rgba[i + 2] + 45
    ).length;
    assert.ok(countFlamePixels(still) > still.length / 40, 'The static fallback must contain painted flames');
    assert.equal(countFlamePixels(embers), 0, 'No painted flame should remain behind the WebGL layer');
    await fire.evaluate(c => c.style.removeProperty('visibility'));
    const first = await hearthPixels();
    const frames = await fire.evaluate(c => c.testDrawCount);
    await page.waitForFunction(n => document.querySelector('.campfire').testDrawCount >= n + 5, frames);
    const second = await hearthPixels();
    assert.ok(first.some((value, i) => Math.abs(value - second[i]) > 4), 'The rendered fire should change shape');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fire.waitFor({ state: 'hidden' });
    assert.equal(await bed.isVisible(), false);
    const restored = await hearthPixels();
    // GPU compositing can round an 8-bit channel by one level.
    assert.ok(still.every((value, i) => Math.abs(value - restored[i]) <= 1), 'Reduced motion restores the painted fire');
  });
}

test('the fire pauses offscreen and recovers after the WebGL context is restored', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const fire = page.locator('canvas.campfire');
  await fire.waitFor();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await fire.waitFor({ state: 'hidden' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await fire.waitFor();

  await fire.evaluate(c => {
    c.testContextLoss = c.getContext('webgl').getExtension('WEBGL_lose_context');
    c.testContextLoss.loseContext();
  });
  await fire.waitFor({ state: 'hidden' });
  await fire.evaluate(c => c.testContextLoss.restoreContext());
  await fire.waitFor();
  assert.ok(await fire.evaluate(c => !c.getContext('webgl').isContextLost()));
});

test('the painting and navigation work when WebGL is unavailable', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      if (type === 'webgl') {
        this.testContextRequested = true;
        return null;
      }
      return getContext.call(this, type, ...options);
    };
  });
  await page.goto(origin);
  const camp = page.getByRole('region', { name: 'Главный экран' });
  await camp.locator('picture img').evaluate(img => img.decode());
  const fire = camp.locator('canvas.campfire');
  assert.equal(await fire.evaluate(c => Boolean(c.testContextRequested)), false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.querySelector('.campfire').testContextRequested);
  assert.equal(await fire.isVisible(), false);
  assert.ok(await camp.locator('picture img').isVisible());
  assert.equal(await camp.locator('.campfire-embers').getAttribute('src'), null);
  await camp.getByRole('link', { name: 'Найти гильдию' }).click();
  await page.waitForURL('**/guilds');
});

test('changing artwork keeps the painted fallback until the matching ember bed loads', async t => {
  const page = await sitePage(t, { mode: 'main', width: 1440 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const fire = page.locator('canvas.campfire');
  const bed = page.locator('.campfire-embers');
  await fire.waitFor();
  assert.match(await bed.getAttribute('src'), /guild-camp-embers\.webp$/);

  const mobileBed = '**/guild-camp-mobile-embers.webp';
  let releaseRequest;
  const gate = new Promise(resolve => { releaseRequest = resolve; });
  await page.route(mobileBed, async route => {
    await gate;
    await route.abort();
  });
  const requested = page.waitForRequest(mobileBed);
  try {
    await page.setViewportSize({ width: 390, height: 860 });
    await requested;
    await fire.waitFor({ state: 'hidden' });
    assert.equal(await bed.isVisible(), false);
  } finally {
    releaseRequest();
  }
  await page.waitForFunction(() => {
    const image = document.querySelector('.campfire-embers');
    return image.complete && image.naturalWidth === 0;
  });
  assert.equal(await fire.isVisible(), false);

  await page.setViewportSize({ width: 1440, height: 860 });
  await fire.waitFor();
  assert.ok(await bed.isVisible());
});
