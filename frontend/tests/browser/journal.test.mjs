import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guide, journal, origin } from './game-site.mjs';

const catalogGame = {
  id: 4,
  name: 'Throne and Liberty',
  slug: 'tl',
  localizations: [{ id: 3, name: 'Европа', servers: [{ id: 6, name: 'Zenith' }] }],
};

const catalogGuilds = [
  {
    id: 8,
    name: 'Nomads',
    logo_card_url: '/assets/images/1.webp',
    game: catalogGame,
    server: { id: 6, name: 'Zenith' },
    localization: { id: 3, name: 'Европа' },
    leader: { name: 'Mage' },
    members_count: 12,
    is_recruiting: true,
    tags: [{ id: 9, name: 'PvE' }],
  },
  { id: 11, name: 'Странники', game: catalogGame, members_count: 0, is_recruiting: false, tags: [] },
];

async function mockGuildDirectory(page) {
  await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: catalogGame } }));
  await page.route('**/api/v1/guilds?**', route => {
    const query = new URL(route.request().url()).searchParams;
    const name = (query.get('name') || '').toLowerCase();
    const guilds = catalogGuilds.filter(guild =>
      guild.name.toLowerCase().includes(name) && (!query.has('is_recruiting') || guild.is_recruiting),
    );
    return route.fulfill({ json: { data: guilds } });
  });
}

test('guild directory matches the home header and exposes the right card actions for guests and members', async t => {
  for (const options of [{ width: 1440 }, { width: 375, member: true }]) {
    const page = await journal(t, options);
    await mockGuildDirectory(page);
    if (options.member) {
      await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    }
    const header = page.getByRole('banner');
    const appearance = () => header.evaluate(el => {
      const style = getComputedStyle(el);
      const brand = document.querySelector('a[aria-label="GG-HUB"]');
      return [style.backgroundColor, style.color, style.borderBottomColor, getComputedStyle(brand.closest('div')).backgroundColor];
    });
    const homeHeader = await appearance();
    await page.goto(origin + '/guilds');
    const open = page.getByRole('article', { name: 'Nomads' });
    const closed = page.getByRole('article', { name: 'Странники' });
    await open.waitFor();
    assert.deepEqual(await appearance(), homeHeader);
    assert.ok(await open.getByText('Набор открыт').isVisible());
    assert.ok(await closed.getByText('Набор закрыт').isVisible());
    assert.deepEqual(await open.locator('dd').allTextContents(), ['Zenith', 'Европа', 'Mage', '12']);
    assert.deepEqual(await closed.locator('dd').allTextContents(), ['0']);
    assert.ok(await open.getByText('PvE').isVisible());
    assert.equal(await open.getByRole('link', { name: 'Подать заявку' }).getAttribute('href'), '/guilds/8/application-form');
    assert.equal(await open.getByRole('link', { name: 'О гильдии' }).getAttribute('href'), '/guilds/8/info');
    assert.equal(await closed.getByRole('link', { name: 'Подать заявку' }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Создать гильдию' }).count(), options.member ? 1 : 0);
    const first = await open.boundingBox();
    const second = await closed.boundingBox();
    assert.ok(options.width < 400 ? second.y >= first.y + first.height : Math.abs(first.y - second.y) < 1);
    const logo = open.locator('img');
    await logo.evaluate(image => image.decode());
    const emblem = await logo.boundingBox();
    const facts = await open.locator('dl').boundingBox();
    assert.ok(emblem.width >= first.width * 0.28);
    assert.ok(Math.abs(emblem.width - emblem.height) < 1);
    assert.ok(facts.x >= emblem.x + emblem.width);
    assert.ok(first.height < 270);
    assert.ok(await closed.getByText('С', { exact: true }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('narrow guild cards wrap long names and tags and show an initial when the logo fails', async t => {
  const page = await journal(t, { width: 320 });
  const name = 'СеверныйВетер'.repeat(4);
  const tagName = 'МежсерверныеСражения'.repeat(3);
  const guild = {
    ...catalogGuilds[0],
    name,
    logo_card_url: '/missing-emblem.webp',
    tags: [{ id: 1, name: tagName }],
  };
  await page.route('**/missing-emblem.webp', route => route.fulfill({ status: 404 }));
  await page.route('**/api/v1/guilds?**', route => route.fulfill({ json: { data: [guild] } }));
  await page.goto(origin + '/guilds');
  const card = page.getByRole('article', { name });
  const initial = card.getByText('С', { exact: true });
  await initial.waitFor();
  const emblem = await initial.boundingBox();
  const facts = await card.locator('dl').boundingBox();
  assert.ok(facts.y >= emblem.y + emblem.height);
  assert.ok(await card.getByText(tagName, { exact: true }).isVisible());
  assert.ok(await card.getByRole('link', { name: 'Подать заявку' }).isVisible());
  assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('public guild profile opens from its card with the home header and member navigation', async t => {
  const profile = {
    ...catalogGuilds[0],
    about_text: '<h2>Наши рейды</h2><p>Играем вместе.</p><ul><li>По субботам</li></ul>',
    charter_text: 'Уважайте других участников.\nСбор в 20:00.',
  };
  for (const options of [{ width: 1440, member: true }, { width: 390, member: true }, { width: 360 }]) {
    const page = await journal(t, options);
    if (options.member) {
      await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    }
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = locator => locator.evaluate(el => {
      const style = getComputedStyle(el);
      return [el.clientWidth, style.backgroundColor, style.color, style.borderColor];
    });
    const homeHeader = await appearance(header);
    const homeSidebar = options.width >= 768 ? await appearance(sidebar) : null;
    await mockGuildDirectory(page);
    await page.route('**/api/v1/guilds/8', route => route.fulfill({ json: { data: profile } }));
    await page.goto(origin + '/guilds');
    await page.getByRole('article', { name: 'Nomads' }).getByRole('link', { name: 'О гильдии' }).click();

    const main = page.getByRole('main');
    await main.getByRole('heading', { name: 'Nomads', level: 1 }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.ok(await sidebar.getByRole('link', { name: 'Журнал гильдии' }).isVisible());
    } else {
      assert.ok(await page.getByRole('link', { name: 'GG-HUB', exact: true }).isVisible());
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const drawer = page.getByRole('dialog', { name: 'Меню' });
      await drawer.waitFor();
      assert.equal(await drawer.getByRole('link', { name: 'Журнал гильдии' }).count(), options.member ? 1 : 0);
      await drawer.getByLabel('Закрыть').click();
      await drawer.waitFor({ state: 'hidden' });
    }
    assert.equal(await main.getByRole('link', { name: 'Подать заявку' }).getAttribute('href'), '/guilds/8/application-form');
    assert.deepEqual(await main.locator('dl dd').allTextContents(), ['Zenith', 'Европа', 'Mage', '12']);
    assert.ok(await main.getByLabel('Теги гильдии').getByText('PvE').isVisible());
    assert.ok(await main.getByRole('tabpanel', { name: 'О гильдии' }).getByRole('heading', { name: 'Наши рейды' }).isVisible());
    await main.getByRole('tab', { name: 'О гильдии' }).focus();
    await page.keyboard.press('ArrowRight');
    const charter = main.getByRole('tabpanel', { name: 'Устав' });
    await charter.waitFor();
    assert.equal(await charter.innerText(), profile.charter_text);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await main.getByRole('link', { name: 'Каталог гильдий' }).click();
    await page.getByRole('article', { name: 'Nomads' }).waitFor();
  }
});

test('guild profile supports direct charter links, missing content and a closed recruitment', async t => {
  const page = await journal(t, { width: 375 });
  const guild = { ...catalogGuilds[1], name: 'Лунный круг', logo_url: '/missing-guild-logo.png' };
  await page.route('**/missing-guild-logo.png', route => route.fulfill({ status: 404 }));
  await page.route('**/api/v1/guilds/11', route => route.fulfill({ json: { data: guild } }));
  await page.goto(origin + '/guilds/11/info?tab=charter');
  const main = page.getByRole('main');
  await main.getByRole('tabpanel', { name: 'Устав' }).getByText('Устав пока не опубликован.').waitFor();
  await main.getByText('ЛК', { exact: true }).waitFor();
  assert.ok(await main.getByText('Набор закрыт').isVisible());
  assert.equal(await main.getByRole('link', { name: 'Подать заявку' }).count(), 0);
  assert.deepEqual(await main.locator('dl dd').allTextContents(), ['0']);
  await main.getByRole('tab', { name: 'О гильдии' }).click();
  await main.getByText('Гильдия пока не добавила описание.').waitFor();
  await page.waitForURL(url => !url.searchParams.has('tab'));
});

test('guild profile retries a failed load and returns to the catalog when the guild was removed', async t => {
  const page = await journal(t);
  let status = 503;
  await page.route('**/api/v1/guilds/8', route => route.fulfill({ status, json: { data: catalogGuilds[0] } }));
  await page.goto(origin + '/guilds/8/info');
  await page.getByRole('alert').filter({ hasText: 'Не удалось загрузить гильдию' }).waitFor();
  status = 200;
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('heading', { level: 1, name: 'Nomads' }).waitFor();
  await page.route('**/api/v1/guilds/404', route => route.fulfill({ status: 404, json: {} }));
  await page.goto(origin + '/guilds/404/info');
  await page.waitForURL(url => url.pathname === '/guilds');
  await page.getByRole('heading', { level: 1, name: 'Гильдии' }).waitFor();
});

const guildApplication = {
  ...catalogGuilds[0],
  application_form_description: 'Сбор по пятницам.',
  application_form_fields: [
    { id: 21, name: 'Позывной', type: 'text', required: true },
    { id: 22, name: 'О себе', type: 'textarea', required: false },
    { id: 23, name: 'Скриншот', type: 'screenshot', required: false },
    { id: 24, name: 'Роль', type: 'select', required: true, options: ['Танк', 'Лекарь'] },
    { id: 25, name: 'Активности', type: 'multiselect', required: true, options: ['Рейды', 'Арена'] },
  ],
};

test('guests preview the configured guild application and can sign in or register with a return link', async t => {
  const page = await journal(t, { width: 375 });
  const headerPaint = () => page.getByRole('banner').evaluate(el => getComputedStyle(el).backgroundColor);
  const homePaint = await headerPaint();
  const path = '/guilds/8/application-form';
  await page.route('**/api/v1/guilds/8', route => route.fulfill({ json: { data: guildApplication } }));
  await page.route('**/api/v1/guilds/8/application-form', route => route.fulfill({ json: { data: guildApplication } }));
  await page.goto(origin + '/guilds/8/info');
  await page.getByRole('link', { name: 'Подать заявку' }).click();
  const main = page.getByRole('main');
  const form = main.getByRole('form');
  await form.waitFor();
  assert.equal(await headerPaint(), homePaint);
  assert.ok(await main.getByLabel('Гильдия', { exact: true }).getByText('Nomads').isVisible());
  assert.ok(await form.getByText('Сбор по пятницам.').isVisible());
  for (const name of ['Персонаж', 'Позывной', 'О себе', 'Скриншот', 'Роль', 'Активности']) {
    assert.ok(await form.getByLabel(new RegExp('^' + name)).isDisabled());
  }
  for (const [name, pathname] of [['Войти', '/login'], ['Регистрация', '/register']]) {
    const link = new URL(await main.getByRole('link', { name, exact: true }).getAttribute('href'), origin);
    assert.equal(link.pathname, pathname);
    assert.equal(link.searchParams.get('redirect'), path);
  }
  assert.equal(await form.getByRole('button', { name: 'Подать заявку' }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('eligible members submit configured fields and the selected old roster record, and can retry after validation', async t => {
  const page = await journal(t, { member: true, width: 1440 });
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  await sidebar.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  const sidebarPaint = () => sidebar.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
  const homeSidebar = await sidebarPaint();
  const attempts = [];
  await page.route('**/api/v1/guilds/8/application-form', route => route.fulfill({ json: { data: guildApplication } }));
  await page.route('**/api/v1/characters?game_id=4', route => route.fulfill({
    json: { data: [
      { id: 1, name: 'Другой сервер', server_id: 9 },
      { id: 2, name: 'Состоит в гильдии', server_id: 6, guild: { id: 19 } },
      { id: 3, name: 'Ranger', server_id: 6, guild: null },
    ] },
  }));
  await page.route('**/api/v1/guilds/8/shadow-matches/3', route => route.fulfill({
    json: { data: [{ id: 41, name: 'Старая карточка', classes: [] }] },
  }));
  await page.route('**/api/v1/guilds/8/applications', route => {
    attempts.push(route.request().postDataJSON());
    return route.fulfill(attempts.length === 1
      ? { status: 422, json: { message: 'Проверьте данные', errors: { character_id: ['Уже есть заявка.'] } } }
      : { status: 201, json: { data: { id: 1 } } });
  });
  await page.goto(origin + '/guilds/8/application-form');
  const form = page.getByRole('form');
  const character = form.getByRole('combobox', { name: /Персонаж/ });
  await character.click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Ranger']);
  await page.getByRole('option', { name: 'Ranger' }).click();
  assert.deepEqual(await sidebarPaint(), homeSidebar);
  await form.getByLabel('Карточка в прежнем составе').click();
  await page.getByRole('option', { name: /Старая карточка/ }).click();
  const send = form.getByRole('button', { name: 'Подать заявку' });
  assert.ok(await send.isDisabled());
  await form.getByLabel(/Позывной/).fill('Лис');
  await form.getByLabel('О себе', { exact: true }).fill('Готов к рейдам.');
  await form.getByLabel(/Роль/).click();
  await page.getByRole('option', { name: 'Лекарь' }).click();
  assert.ok(await send.isDisabled());
  await form.getByLabel(/Активности/).click();
  await page.getByRole('checkbox', { name: 'Арена' }).check();
  await page.getByRole('checkbox', { name: 'Рейды' }).check();
  await page.keyboard.press('Escape');
  const image = form.getByLabel('Скриншот', { exact: true });
  await image.fill('https://example.test/page');
  assert.ok(await form.getByText('Проверьте адрес и формат изображения.').isVisible());
  assert.ok(await send.isDisabled());
  await image.fill('https://example.test/build.webp?v=2');
  await send.click();
  await form.getByRole('alert').filter({ hasText: 'Уже есть заявка.' }).waitFor();
  assert.equal(await form.getByLabel(/Позывной/).inputValue(), 'Лис');
  await send.click();
  await page.getByRole('heading', { name: 'Заявка отправлена' }).waitFor();
  assert.equal(await page.getByRole('form').count(), 0);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], {
    character_id: 3,
    shadow_character_id: 41,
    form_data: {
      21: 'Лис', 22: 'Готов к рейдам.', 23: 'https://example.test/build.webp?v=2',
      24: 'Лекарь', 25: '["Арена","Рейды"]',
    },
  });
  assert.deepEqual(attempts[1], attempts[0]);
});

test('application distinguishes closed recruitment, missing guilds and unavailable characters', async t => {
  const page = await journal(t, { member: true, width: 390 });
  let formStatus = 503;
  let charactersStatus = 503;
  await page.route('**/api/v1/guilds/8/application-form', route => route.fulfill({
    status: formStatus, json: formStatus === 200 ? { data: guildApplication } : { message: 'Анкета недоступна' },
  }));
  await page.route('**/api/v1/characters?game_id=4', route => route.fulfill({
    status: charactersStatus, json: { data: [] },
  }));
  await page.goto(origin + '/guilds/8/application-form');
  await page.getByRole('alert').filter({ hasText: 'Анкета недоступна' }).waitFor();
  formStatus = 200;
  await page.getByRole('button', { name: 'Повторить' }).click();
  const form = page.getByRole('form');
  await form.getByRole('alert').filter({ hasText: 'Не удалось загрузить персонажей.' }).waitFor();
  charactersStatus = 200;
  await form.getByRole('button', { name: 'Повторить' }).click();
  await form.getByRole('link', { name: 'Создать персонажа' }).waitFor();
  assert.ok(await form.getByRole('button', { name: 'Подать заявку' }).isDisabled());
  await page.route('**/api/v1/guilds/11/application-form', route => route.fulfill({
    json: { data: { ...guildApplication, id: 11, is_recruiting: false } },
  }));
  await page.goto(origin + '/guilds/11/application-form');
  await page.getByText('Сейчас гильдия не принимает заявки.').waitFor();
  assert.equal(await page.getByRole('form').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'К списку гильдий' }).getAttribute('href'), '/guilds');
  await page.route('**/api/v1/guilds/404/application-form', route => route.fulfill({ status: 404, json: {} }));
  await page.goto(origin + '/guilds/404/application-form');
  await page.getByRole('alert').filter({ hasText: 'Гильдия не найдена.' }).waitFor();
  assert.equal(await page.getByRole('form').count(), 0);
});

test('guild search, recruitment and dependent filters can be combined, restored and cleared on mobile', async t => {
  const page = await journal(t, { width: 390 });
  await mockGuildDirectory(page);
  await page.goto(origin + '/guilds');
  const card = page.getByRole('article', { name: 'Nomads' });
  const closed = page.getByRole('article', { name: 'Странники' });
  await closed.waitFor();
  const search = page.getByRole('searchbox', { name: 'Название гильдии' });
  const filters = page.getByRole('button', { name: /^Фильтры/ });
  await page.getByRole('button', { name: 'Открытый набор' }).click();
  await closed.waitFor({ state: 'hidden' });
  await filters.click();
  const server = page.getByLabel('Сервер', { exact: true });
  assert.ok(await server.isDisabled());
  await page.getByLabel('Локализация', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'Европа' }).check();
  await page.keyboard.press('Escape');
  await server.click();
  await page.getByRole('checkbox', { name: 'Zenith' }).check();
  await page.keyboard.press('Escape');
  await page.getByLabel('Теги', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'PvE' }).check();
  await page.keyboard.press('Escape');
  const filteredRequest = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname.endsWith('/api/v1/guilds') && url.searchParams.get('name') === 'Nom';
  });
  await search.fill('Nom');
  const params = new URL((await filteredRequest).url()).searchParams;
  assert.equal(params.get('game_id'), '4');
  assert.equal(params.get('is_recruiting'), '1');
  assert.ok([...params].some(([key, value]) => key.startsWith('server_ids') && value === '6'));
  assert.ok([...params].some(([key, value]) => key.startsWith('localization_ids') && value === '3'));
  await page.waitForURL(url => url.searchParams.get('tag_ids') === '9' && url.searchParams.get('name') === 'Nom');
  await page.goto(origin + '/guilds');
  await card.waitFor();
  assert.equal(await search.inputValue(), 'Nom');
  assert.equal(await filters.getAttribute('aria-expanded'), 'true');
  assert.equal(await server.innerText(), 'Zenith');
  await search.fill('Несуществующая');
  await page.getByText('По этим фильтрам гильдий не найдено.').waitFor();
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await closed.waitFor();
  await page.waitForURL(url => url.pathname === '/guilds' && !url.search);
  assert.equal(await search.inputValue(), '');
  assert.ok(await server.isDisabled());
});

test('catalog on the main domain filters by game and tags and clears dependent servers', async t => {
  const page = await journal(t);
  await mockGuildDirectory(page);
  await page.route('**/api/v1/context', route => route.fulfill({ json: { data: { mode: 'main', game: null } } }));
  await page.route('**/api/v1/games', route => route.fulfill({ json: { data: [catalogGame] } }));
  await page.goto(origin + '/guilds?game_id=4&localization_ids=3&server_ids=6');
  const open = page.getByRole('article', { name: 'Nomads' });
  const closed = page.getByRole('article', { name: 'Странники' });
  await closed.waitFor();
  assert.ok(await open.getByText(catalogGame.name).isVisible());
  const game = page.getByRole('combobox', { name: 'Игра', exact: true });
  assert.equal(await game.innerText(), catalogGame.name);
  assert.equal(await page.getByLabel('Сервер', { exact: true }).innerText(), 'Zenith');
  const cardColor = await open.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.getByLabel('Теги', { exact: true }).click();
  const popup = page.getByRole('menu');
  assert.equal(await popup.evaluate(el => getComputedStyle(el).backgroundColor), cardColor);
  await page.getByRole('checkbox', { name: 'PvE' }).check();
  await page.keyboard.press('Escape');
  await open.waitFor();
  await closed.waitFor({ state: 'hidden' });
  await game.click();
  await page.getByRole('option', { name: 'Все игры' }).click();
  await page.waitForURL(url => url.search === '?tag_ids=9');
  assert.ok(await page.getByLabel('Сервер', { exact: true }).isDisabled());
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await closed.waitFor();
});

test('late guild search responses do not replace the latest results', async t => {
  const page = await journal(t);
  await mockGuildDirectory(page);
  await page.goto(origin + '/guilds');
  const nomads = page.getByRole('article', { name: 'Nomads' });
  await nomads.waitFor();
  let finishFirst;
  const held = new Promise(resolve => { finishFirst = resolve; });
  await page.route('**/api/v1/guilds?**', async route => {
    if (new URL(route.request().url()).searchParams.get('name') !== 'Nom') {
      return route.fallback();
    }
    await held;
    return route.fulfill({ json: { data: [catalogGuilds[0]] } });
  });
  const search = page.getByRole('searchbox', { name: 'Название гильдии' });
  const pending = page.waitForRequest(request => new URL(request.url()).searchParams.get('name') === 'Nom');
  await search.fill('Nom');
  await pending;
  await search.fill('Стран');
  await nomads.waitFor({ state: 'hidden' });
  const finished = page.waitForEvent('requestfinished', request => new URL(request.url()).searchParams.get('name') === 'Nom');
  finishFirst();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.locator('main article h2').allTextContents(), ['Странники']);
});

test('guild directory displays errors separately and can retry an empty catalog', async t => {
  const page = await journal(t);
  let fail = true;
  await page.route('**/api/v1/guilds?**', route => route.fulfill(fail
    ? { status: 503, json: { message: 'Каталог временно недоступен' } }
    : { json: { data: [] } }));
  await page.goto(origin + '/guilds');
  await page.getByRole('alert').filter({ hasText: 'Каталог временно недоступен' }).waitFor();
  assert.equal(await page.getByText('В каталоге пока нет гильдий.').count(), 0);
  fail = false;
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('В каталоге пока нет гильдий.').waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
});

test('guest sees the original title and embedded video in the authored order', async t => {
  const page = await journal(t);
  const card = page.getByRole('article');
  await card.getByRole('heading', { name: guide.title, exact: true }).waitFor();
  const bounds = await card.boundingBox();
  assert.ok(Math.abs(bounds.x + bounds.width / 2 - 640) < 2);
  assert.equal(await page.locator('main').getByText('Журнал гильдии', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Боковое меню').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Войти' }).innerText(), '');
  assert.equal(await card.getByText('T3 · Basic', { exact: true }).count(), 0);
  assert.equal(await card.getByText('14 марта').count(), 1);
  assert.equal(await card.getByText('Описание гайда').count(), 1);
  assert.equal(await card.getByRole('link', { name: 'Читать пост' }).getAttribute('href'), '/posts/7');
  assert.equal(await card.getByRole('link', { name: '17 комментариев' }).getAttribute('href'), '/posts/7#comments');
  await page.getByRole('button', { name: 'Тема оформления' }).click();
  await page.getByRole('menuitem', { name: 'Тёмная тема' }).click();
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  assert.equal(await card.getByRole('img').count(), 0);
  assert.equal(await card.getByRole('button').count(), 0);
  let viewsRequested = 0;
  await page.route('**/api/v1/posts/7', route => {
    viewsRequested++;
    return route.fulfill({ json: { data: { ...guide, views_count: 3 } } });
  });
  const player = card.locator('iframe');
  await player.waitFor();
  const src = new URL(await player.getAttribute('src'));
  assert.equal(src.hostname, 'vk.com');
  assert.equal(src.searchParams.get('oid'), '-10');
  assert.equal(src.searchParams.get('id'), '123');
  assert.equal(src.searchParams.get('js_api'), '1');
  assert.equal(src.searchParams.has('autoplay'), false);
  assert.ok(await player.evaluate(el =>
    el.parentElement.nextElementSibling?.textContent === 'Описание гайда',
  ));
  assert.equal(viewsRequested, 0);
  await page.clock.install();
  await page.clock.fastForward(2000);
  await page.frameLocator('article iframe').locator('video').evaluate(() => {
    window.parent.postMessage({ event: 'started' }, '*');
    window.parent.postMessage({ event: 'resumed' }, '*');
  });
  await card.getByLabel('Просмотры: 3').waitFor();
  assert.equal(viewsRequested, 1);
});

test('mobile guest opens public navigation from the right without overflowing the viewport', async t => {
  const page = await journal(t, { width: 360 });
  await page.getByRole('article').waitFor();
  assert.ok(await page.getByRole('link', { name: 'GG-HUB', exact: true }).isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  const drawer = page.getByRole('dialog', { name: 'Меню' });
  await drawer.waitFor();
  const bounds = await drawer.boundingBox();
  assert.ok(bounds.x > 0 && Math.abs(bounds.x + bounds.width - 360) < 2);
  assert.deepEqual(await drawer.getByRole('link').allTextContents(), ['Главная', 'Гильдии', 'Игры']);
  await drawer.getByLabel('Закрыть').click();
  await drawer.waitFor({ state: 'hidden' });
});

test('member sidebar expands permitted guild links and remembers an explicit collapse', async t => {
  const page = await journal(t, { member: true });
  const sidebar = page.getByLabel('Боковое меню');
  const toggle = sidebar.getByRole('button', { name: 'Гильдия', exact: false });
  await sidebar.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  assert.equal(await sidebar.getByRole('link', { name: 'Аукцион' }).count(), 0);
  assert.equal(await sidebar.getByRole('link', { name: 'Роли и права' }).count(), 0);
  assert.equal(await sidebar.locator('img').count(), 0);
  const appearance = () => sidebar.evaluate(el => {
    const style = getComputedStyle(el);
    return [el.getBoundingClientRect().width, style.backgroundColor, style.color, style.borderRightColor];
  });
  const homeAppearance = await appearance();
  for (const path of ['/my-posts', '/my-posts/create']) {
    await page.goto(origin + path);
    await sidebar.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
    assert.deepEqual(await appearance(), homeAppearance);
  }
  await toggle.click();
  await page.goto(origin + '/my-posts');
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  await sidebar.getByRole('link', { name: 'Календарь событий' }).waitFor();
});

test('the mobile guild menu opens from the right on an inner page and closes on navigation', async t => {
  const page = await journal(t, { member: true, width: 390 });
  await page.goto(origin + '/my-posts');
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  const drawer = page.getByRole('dialog', { name: 'Меню' });
  await drawer.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
  const bounds = await drawer.boundingBox();
  assert.ok(bounds.x > 0 && Math.abs(bounds.x + bounds.width - 390) < 2);
  await drawer.getByRole('link', { name: 'Журнал', exact: true }).click();
  await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
  await drawer.waitFor({ state: 'hidden' });
});

test('text and image posts keep their content and need no video artwork', async t => {
  const posts = [
    { ...guide, preview: 'Обычный текст', title: 'Без изменений (часть 1)', comments_count: 1 },
    {
      ...guide,
      id: 8,
      preview: '<p>Маршрут</p><p><img src="/guide.jpg" alt="Карта"></p><p>Финиш</p>',
      title: null,
      comments_count: 22,
    },
  ];
  const page = await journal(t, { posts });
  await page.getByRole('heading', { name: 'Без изменений (часть 1)' }).waitFor();
  const imagePost = page.getByRole('article').filter({ hasText: 'Маршрут' });
  await imagePost.waitFor();
  assert.equal(await imagePost.getByRole('heading').count(), 0);
  const image = imagePost.getByRole('img', { name: 'Карта' });
  assert.equal(await image.getAttribute('src'), '/guide.jpg');
  assert.deepEqual(await image.evaluate(el => [
    el.parentElement.previousElementSibling?.textContent,
    el.parentElement.nextElementSibling?.textContent,
  ]), ['Маршрут', 'Финиш']);
  assert.equal(await page.getByText('Обычный текст').count(), 1);
  assert.equal(await page.getByRole('img', { name: 'Карта' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: /Воспроизвести видео/ }).count(), 0);
  assert.equal(await page.getByRole('link', { name: '1 комментарий', exact: true }).count(), 1);
  assert.equal(await page.getByRole('link', { name: '22 комментария', exact: true }).count(), 1);
});

test('empty journal has no placeholder post or player', async t => {
  const page = await journal(t, { posts: [] });
  await page.getByText('В журнале пока нет постов.').waitFor();
  assert.equal(await page.getByRole('article').count(), 0);
});

test('member header actions share a center line and titles stay compact at both widths', async t => {
  for (const width of [1280, 390]) {
    const page = await journal(t, { member: true, width });
    const centers = [];
    const labels = ['Голосования', 'События сегодня', 'Оповещения', 'Меню пользователя'];
    for (const label of labels) {
      const action = page.getByRole('button', { name: label, exact: true });
      const icon = action.locator(':scope > span').first();
      const bounds = await icon.boundingBox();
      centers.push(bounds.y + bounds.height / 2);
      if (width === 1280) {
        const target = await action.boundingBox();
        assert.equal(target.width, 36);
        assert.equal(target.height, 36);
      }
    }
    assert.ok(Math.max(...centers) - Math.min(...centers) <= 1);
    const titleSize = await page.getByRole('heading', { name: guide.title })
      .evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    assert.ok(titleSize >= 20 && titleSize <= 26);
  }
});

async function composer(t, { post, width = 1536 } = {}) {
  const page = await journal(t, { member: true, width });
  const guild = { id: 8, name: 'Nomads' };
  const requests = [];
  await page.route('**/api/v1/characters?*', route => route.fulfill({
    json: { data: [
      { id: 12, name: 'Mage', guild, is_main: true },
      { id: 13, name: 'Archer', guild: null, is_main: false },
    ] },
  }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({
    json: { data: { ...guild, my_permission_slugs: ['dobavliat-post', 'redaktirovat-post'] } },
  }));
  await page.route('**/api/v1/user/posts**', route => {
    if (route.request().method() !== 'GET') requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: route.request().url().endsWith('/7') ? post : [] } });
  });
  await page.goto(origin + (post ? '/my-posts/7/edit' : '/my-posts/create'));
  await page.locator('#title').waitFor();
  return { page, requests };
}

test('personal cards show both publication settings, original media and only permitted editing actions', async t => {
  const page = await journal(t, { member: true });
  const main = page.getByRole('main');
  const homeCard = await main.getByRole('article').boundingBox();
  const draft = {
    ...guide,
    title: 'Запись перед рейдом',
    is_visible_global: true,
    status_global: 'pending',
    status_global_label: 'На модерации',
    is_visible_guild: false,
    status_guild: 'hidden',
    status_guild_label: 'Скрыт',
  };
  const blocked = {
    ...draft,
    id: 8,
    title: 'Архив',
    preview: 'Текст архивной записи',
    is_visible_guild: true,
    status_global: 'blocked',
    status_global_label: 'Заблокирован',
    status_guild: 'blocked',
    status_guild_label: 'Заблокирован',
  };
  const partial = {
    ...blocked,
    id: 9,
    title: 'Заметки',
    preview: null,
    body: '<p>Текст без сохранённого превью.</p>',
    status_guild: 'draft',
    status_guild_label: 'Черновик',
  };
  await page.route('**/api/v1/user/posts', route => route.fulfill({ json: { data: [draft, blocked, partial] } }));
  let publicRequests = 0;
  await page.route('**/api/v1/posts/7', route => {
    publicRequests++;
    return route.fulfill({ json: { data: guide } });
  });
  await page.goto(origin + '/my-posts');
  await main.getByRole('heading', { level: 1, name: 'Мои посты' }).waitFor();
  const add = main.getByRole('link', { name: 'Добавить пост' });
  assert.equal(await add.getAttribute('href'), '/my-posts/create');
  const card = main.getByRole('article').filter({ hasText: draft.title });
  await card.waitFor();
  const bounds = await card.boundingBox();
  assert.ok(Math.abs(bounds.x - homeCard.x) < 2 && Math.abs(bounds.width - homeCard.width) < 2);
  assert.equal(await card.getByRole('link', { name: 'Редактировать' }).getAttribute('href'), '/my-posts/7/edit');
  assert.deepEqual((await card.locator('dl dd').allInnerTexts()).map(text => text.trim()), ['На модерации', 'Не включено']);
  assert.ok(await card.getByText('17 комментариев').isVisible());
  const archived = main.getByRole('article').filter({ hasText: blocked.title });
  assert.equal(await archived.getByRole('link').count(), 0);
  assert.ok(await archived.getByText('Редактирование недоступно').isVisible());
  assert.deepEqual((await archived.locator('dl dd').allInnerTexts()).map(text => text.trim()), ['Заблокирован', 'Заблокирован']);
  const editable = main.getByRole('article').filter({ hasText: partial.title });
  assert.ok(await editable.getByText('Текст без сохранённого превью.').isVisible());
  assert.equal(await editable.getByRole('link', { name: 'Редактировать' }).getAttribute('href'), '/my-posts/9/edit');
  await card.frameLocator('iframe').locator('video').waitFor();
  await page.clock.install();
  await page.clock.fastForward(2000);
  await card.frameLocator('iframe').locator('video').evaluate(() => window.parent.postMessage('started', '*'));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  assert.equal(publicRequests, 0);
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await add.click();
  await page.waitForURL('**/my-posts/create');
});

test('personal post status filters match each journal separately and in combination', async t => {
  const page = await journal(t, { member: true, width: 375 });
  const posts = [
    ['Сбор на рейд', 'pending', 'published'],
    ['Тактика босса', 'pending', 'draft'],
    ['Итоги рейда', 'published', 'published'],
    ['Скрытая запись', 'hidden', 'rejected'],
    ['Архив', 'blocked', 'blocked'],
    ['Только в гильдии', 'hidden', 'draft'],
    ['Только в общем', 'draft', 'hidden'],
  ].map(([title, global, guild], index) => ({
    id: index + 1,
    title,
    status_global: global,
    status_guild: guild,
    is_visible_global: title !== 'Только в гильдии',
    is_visible_guild: title !== 'Только в общем',
  }));
  await page.route('**/api/v1/user/posts', route => route.fulfill({ json: { data: posts } }));
  await page.goto(origin + '/my-posts');

  const main = page.getByRole('main');
  const titles = main.getByRole('heading', { level: 2 });
  const reset = main.getByRole('button', { name: 'Сбросить фильтры' });
  async function selectStatus(journalName, status) {
    await main.getByRole('combobox', { name: journalName, exact: true }).click();
    await page.getByRole('option', { name: status, exact: true }).click();
  }

  await reset.waitFor();
  assert.ok(await reset.isDisabled());
  await selectStatus('Журнал гильдии', 'Опубликован');
  assert.deepEqual(await titles.allTextContents(), ['Сбор на рейд', 'Итоги рейда']);
  await selectStatus('Общий журнал', 'На модерации');
  assert.deepEqual(await titles.allTextContents(), ['Сбор на рейд']);
  await selectStatus('Журнал гильдии', 'Все статусы');
  assert.deepEqual(await titles.allTextContents(), ['Сбор на рейд', 'Тактика босса']);
  await selectStatus('Общий журнал', 'Скрыт');
  assert.deepEqual(await titles.allTextContents(), ['Скрытая запись']);
  await selectStatus('Журнал гильдии', 'Отклонён');
  assert.deepEqual(await titles.allTextContents(), ['Скрытая запись']);
  await selectStatus('Общий журнал', 'Не включено');
  await main.getByText('Нет постов с выбранными статусами.').waitFor();
  assert.equal(await titles.count(), 0);
  await selectStatus('Журнал гильдии', 'Черновик');
  assert.deepEqual(await titles.allTextContents(), ['Только в гильдии']);
  await selectStatus('Общий журнал', 'Все статусы');
  await selectStatus('Журнал гильдии', 'Не включено');
  assert.deepEqual(await titles.allTextContents(), ['Только в общем']);
  await selectStatus('Журнал гильдии', 'Заблокирован');
  assert.deepEqual(await titles.allTextContents(), ['Архив']);
  await reset.click();
  assert.deepEqual(await titles.allTextContents(), posts.map(post => post.title));
  assert.ok(await reset.isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('mobile personal feed supports loading, retry and an empty collection', async t => {
  const page = await journal(t, { member: true, width: 360 });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let attempts = 0;
  await page.route('**/api/v1/user/posts', async route => {
    attempts++;
    if (attempts === 1) {
      await pending;
      return route.fulfill({ status: 503, json: { message: 'Не удалось загрузить посты.' } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/my-posts', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  try {
    await main.getByText('Загрузка постов').waitFor({ state: 'attached' });
    assert.equal(await main.getByText('У вас пока нет постов.').count(), 0);
  } finally {
    release();
  }
  await main.getByRole('alert').waitFor();
  await main.getByRole('button', { name: 'Повторить' }).click();
  await main.getByText('У вас пока нет постов.').waitFor();
  assert.equal(await main.getByRole('article').count(), 0);
  assert.equal(attempts, 2);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('guests go to login before requesting personal posts', async t => {
  const page = await journal(t);
  let personalRequests = 0;
  await page.route('**/api/v1/user/posts', route => {
    personalRequests++;
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/my-posts');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/my-posts');
  assert.equal(personalRequests, 0);
});

test('publication and author controls stay in place when changing journal settings', async t => {
  const draft = {
    ...guide,
    body: '<p>Текст черновика</p>',
    character_id: 12,
    status_global: 'draft',
    status_guild: 'draft',
    is_visible_global: false,
    is_visible_guild: false,
  };
  for (const options of [{ width: 1440 }, { width: 390, post: draft }]) {
    const { page } = await composer(t, options);
    const settings = page.locator('form aside');
    const global = settings.getByRole('checkbox', { name: 'Общий журнал' });
    const guild = settings.getByRole('checkbox', { name: 'Журнал гильдии' });
    const globalStatus = settings.locator('#status-global');
    const guildStatus = settings.locator('#status-guild');
    const signature = settings.locator('#signature');
    const positions = () => settings.locator('section, [role="combobox"], button[type="submit"]').evaluateAll(elements => {
      const top = elements[0].closest('form').getBoundingClientRect().top;
      return elements.map(element => {
        const rect = element.getBoundingClientRect();
        return [Math.round(rect.top - top), Math.round(rect.height)];
      });
    });

    await page.waitForFunction(() => document.querySelector('input[aria-label="Журнал гильдии"]')?.disabled === false);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await settings.getByRole('heading').allTextContents(), ['Публикация', 'Автор']);
    assert.ok(await globalStatus.isVisible() && await globalStatus.isDisabled());
    assert.ok(await guildStatus.isVisible() && await guildStatus.isDisabled());
    assert.ok(await signature.isVisible() && await signature.isDisabled());
    const initial = await positions();

    await global.check();
    await guild.check();
    await guildStatus.click();
    await page.getByRole('option', { name: 'Опубликован' }).click();
    assert.ok(await globalStatus.isEnabled() && await signature.isEnabled());
    assert.deepEqual(await positions(), initial);

    await guild.uncheck();
    assert.ok(await guildStatus.isDisabled());
    assert.equal(await guildStatus.innerText(), 'Не включено');
    assert.deepEqual(await positions(), initial);
    await guild.check();
    assert.equal(await guildStatus.innerText(), 'Опубликован');
    await settings.locator('#character').click();
    await page.getByRole('option', { name: 'Archer' }).click();
    assert.ok(await guild.isDisabled() && await guildStatus.isDisabled());
    assert.deepEqual(await positions(), initial);
  }
});

test('publishes using two independent selections and preserves aligned video in the preview and payload', async t => {
  const { page, requests } = await composer(t);
  await page.getByLabel('Заголовок', { exact: true }).fill('Видео к рейду');
  await page.getByRole('button', { name: 'Вставить видео' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Ссылка на видео').fill('https://vk.com/video-10_123');
  await dialog.getByLabel('По центру').check();
  await dialog.getByRole('button', { name: 'Вставить', exact: true }).click();
  const embed = page.locator('.ProseMirror [data-video-embed]');
  assert.equal(await embed.getAttribute('data-align'), 'center');
  await embed.click();
  for (const [label, value] of [['Слева', 'left'], ['По центру', 'center'], ['Справа', 'right']]) {
    await page.getByRole('button', { name: 'Видео — ' + label }).click();
    assert.equal(await embed.getAttribute('data-align'), value);
  }
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  const preview = page.getByLabel('Предпросмотр поста').locator('[data-align="right"]');
  await preview.waitFor();
  const [right, parentRight, leftSpace] = await preview.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const parent = el.parentElement.getBoundingClientRect();
    return [rect.right, parent.right, rect.left - parent.left];
  });
  assert.ok(Math.abs(right - parentRight) < 2 && leftSpace > 0);
  await page.getByRole('checkbox', { name: 'Общий журнал' }).check();
  await page.getByRole('checkbox', { name: 'Журнал гильдии' }).check();
  await page.getByRole('combobox', { name: 'Статус — Журнал гильдии' }).click();
  await page.getByRole('option', { name: 'Опубликован' }).click();
  await page.getByRole('button', { name: 'Сохранить пост' }).click();
  await page.waitForURL('**/my-posts');
  assert.equal(requests[0].status_global, 'draft');
  assert.equal(requests[0].status_guild, 'published');
  assert.match(requests[0].body, /data-align="right"/);
});

test('editing on mobile restores video alignment and preserves the locked journal status', async t => {
  const { page, requests } = await composer(t, { width: 390, post: {
    ...guide,
    character_id: 12,
    body: '<div data-video-embed="" data-align="center"><iframe src="https://vk.com/video_ext.php?oid=-10&amp;id=123"></iframe></div>',
    status_global: 'rejected',
    status_guild: 'pending',
    is_visible_global: true,
    is_visible_guild: true,
  } });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getByRole('combobox', { name: 'Статус — Общий журнал' }).innerText(), 'Отклонён');
  assert.ok(await page.getByRole('combobox', { name: 'Персонаж' }).isDisabled());
  assert.ok(await page.getByRole('checkbox', { name: 'Журнал гильдии' }).isDisabled());
  const guildStatus = page.getByRole('combobox', { name: 'Статус — Журнал гильдии' });
  assert.equal(await guildStatus.innerText(), 'На модерации');
  assert.ok(await guildStatus.isDisabled());
  const player = page.locator('.ProseMirror [data-video-embed]');
  assert.equal(await player.getAttribute('data-align'), 'center');
  await player.click();
  await page.getByRole('button', { name: 'Видео — Слева' }).click();
  await page.getByRole('checkbox', { name: 'Общий журнал' }).uncheck();
  await page.getByRole('button', { name: 'Сохранить пост' }).click();
  await page.waitForURL('**/my-posts');
  assert.equal(requests[0].status_global, 'hidden');
  assert.equal(requests[0].status_guild, 'pending');
  assert.match(requests[0].body, /data-align="left"/);
});

test('character and signature selects respect guild permissions and send the selected author', async t => {
  const { page, requests } = await composer(t);
  const character = page.getByRole('combobox', { name: 'Персонаж', exact: true });
  const signature = page.getByRole('combobox', { name: 'Подпись поста', exact: true });
  const guild = page.getByRole('checkbox', { name: 'Журнал гильдии' });
  await page.getByRole('checkbox', { name: 'Общий журнал' }).check();
  await guild.check();
  await signature.click();
  assert.ok(await page.getByRole('option', { name: 'От имени гильдии' }).isDisabled());
  await page.getByRole('option', { name: 'Анонимно' }).click();
  await character.click();
  await page.getByRole('option', { name: 'Archer' }).click();
  assert.ok(await guild.isDisabled());
  assert.equal(await guild.isChecked(), false);
  assert.equal(await signature.innerText(), 'Анонимно');
  await page.getByLabel('Заголовок', { exact: true }).fill('Записки лучника');
  await page.locator('.ProseMirror').fill('Текст поста.');
  await page.getByRole('button', { name: 'Сохранить пост' }).click();
  await page.waitForURL('**/my-posts');
  assert.equal(requests[0].character_id, 13);
  assert.equal(requests[0].global_visibility_type, 'anonymous');
  assert.equal(requests[0].guild_id, null);
  assert.equal(requests[0].status_guild, 'hidden');
});

test('older bare video embeds retain their source and width when repositioned', async t => {
  const { page, requests } = await composer(t, { post: {
    ...guide,
    character_id: 12,
    body: '<iframe src="https://vk.com/video_ext.php?oid=-10&amp;id=123" width="480" height="270"></iframe>',
    status_global: 'pending',
    status_guild: 'draft',
    is_visible_global: true,
    is_visible_guild: true,
  } });
  const player = page.locator('.ProseMirror [data-video-embed]');
  assert.equal(await player.getAttribute('data-align'), 'left');
  assert.equal(await player.getAttribute('data-width'), '480');
  await player.click();
  await page.getByRole('button', { name: 'Видео — По центру' }).click();
  await page.getByRole('button', { name: 'Сохранить пост' }).click();
  await page.waitForURL('**/my-posts');
  assert.match(requests[0].body, /data-align="center"/);
  assert.match(requests[0].body, /vk.com\/video_ext/);
  assert.equal(requests[0].status_global, 'pending');
  assert.equal(requests[0].status_guild, 'draft');
});
