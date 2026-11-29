import assert from 'node:assert/strict';
import { test } from 'node:test';
import { journal, origin, sitePage } from './game-site.mjs';

const game = {
  max_classes_per_character: 1,
  localizations: [
    { id: 1, name: 'Европа', servers: [{ id: 10, name: 'Starfall' }] },
    { id: 2, name: 'Корея', servers: [{ id: 20, name: 'Solar' }] },
    { id: 3, name: 'Архив', is_active: false, servers: [] },
  ],
  game_classes: [
    { id: 5, name: 'Mage', name_ru: 'Маг' },
    { id: 6, name: 'Ranger', name_ru: 'Лучник' },
  ],
};
const tags = [
  { id: 1, name: 'Рейды', slug: 'raids' },
  { id: 2, name: 'PvP', slug: 'pvp' },
  { id: 3, name: 'Офицер', slug: 'officer', used_by_guild_id: 8 },
  { id: 4, name: 'Личный', slug: 'own', used_by_user_id: 9 },
  { id: 5, name: 'Скрыт', slug: 'hidden', is_hidden: true },
];
const roster = [
  {
    id: 41, name: 'Астра', is_main: true, guild: { id: 8, name: 'Север' },
    avatar_url: '/assets/images/1.webp',
    localization: game.localizations[0], server: game.localizations[0].servers[0],
    game_classes: [game.game_classes[0]], tags: [tags[2], tags[0], tags[3], tags[1]],
  },
  {
    id: 42, name: 'Лин', is_main: false, guild: null, tags: [tags[0]],
    localization: game.localizations[1], server: game.localizations[1].servers[0],
    game_classes: [game.game_classes[1]],
  },
];

async function mockDirectory(page, respond = route => route.fulfill({ json: { data: roster } })) {
  await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: game } }));
  await page.route('**/api/v1/tags*', route => route.fulfill({ json: { data: tags } }));
  await page.route(/\/api\/v1\/games\/4\/characters(?:\?|$)/, respond);
}

test('directory shares the home layout and has separate keyboard-accessible profile and guild links', async t => {
  for (const width of [1400, 390]) {
    const page = await journal(t, { member: true, width });
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    const appearance = locator => locator.evaluate(el => {
      const style = getComputedStyle(el);
      return [el.clientWidth, style.backgroundColor, style.color, style.borderColor];
    });
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;

    await mockDirectory(page);
    await page.goto(origin + '/characters');
    const card = page.getByRole('article', { name: 'Астра' });
    await card.waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
    assert.equal(await page.getByRole('main').getByRole('link', { name: 'Мои персонажи' }).getAttribute('href'), '/my-characters');
    assert.ok(await card.getByText('Основной').isVisible());
    assert.ok(await card.getByText('Маг').isVisible());
    assert.ok(await card.getByText('Европа').isVisible());
    assert.ok(await card.getByText('Starfall').isVisible());
    assert.equal(await card.locator('img').first().getAttribute('src'), roster[0].avatar_url);
    const tagNames = await card.getByLabel('Теги персонажа').locator(':scope > *').allTextContents();
    assert.deepEqual(tagNames.map(name => name.trim()), ['Рейды', 'PvP', 'Офицер', 'Личный']);

    const second = page.getByRole('article', { name: 'Лин' });
    assert.equal(await second.getByRole('link').count(), 1);
    assert.equal(await second.getByText('Основной').count(), 0);
    assert.ok(await second.getByText('ЛИ', { exact: true }).isVisible());
    const firstBox = await card.boundingBox();
    const secondBox = await second.boundingBox();
    assert.equal(firstBox.y === secondBox.y, width > 768);
    const profile = card.getByRole('link', { name: 'Астра', exact: true });
    const guild = card.getByRole('link', { name: 'Гильдия Север' });
    assert.equal(await profile.getAttribute('href'), '/characters/41');
    assert.equal(await guild.getAttribute('href'), '/guilds/8/info');
    if (width > 768) {
      await profile.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL('**/characters/41');
    } else {
      await guild.click();
      await page.waitForURL('**/guilds/8/info');
    }
  }
});

test('shared filter links restore valid options, respect the class limit and prune servers when changing localization', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  const requests = [];
  await mockDirectory(page, route => {
    requests.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { data: roster } });
  });
  await page.goto(origin + '/characters?localization_ids=1,3&server_ids=10,20&game_class_ids=5&game_class_ids=6&common_tag_ids=2,3,4,5');
  await page.getByRole('article', { name: 'Астра' }).waitFor();
  const toggle = page.getByRole('button', { name: /Фильтры/ });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(requests[0].getAll('localization_ids[]'), ['1']);
  assert.deepEqual(requests[0].getAll('server_ids[]'), ['10']);
  assert.deepEqual(requests[0].getAll('game_class_ids[]'), ['5']);
  assert.equal(new URL(page.url()).searchParams.get('common_tag_ids'), '2');

  await page.getByLabel('Классы', { exact: true }).click();
  assert.ok(await page.getByLabel('Маг', { exact: true }).isChecked());
  assert.ok(await page.getByLabel('Лучник', { exact: true }).isDisabled());
  await page.keyboard.press('Escape');

  await page.getByLabel('Общие теги', { exact: true }).click();
  assert.deepEqual(await page.getByRole('menu').getByRole('checkbox').count(), 2);
  await page.getByRole('checkbox', { name: 'Рейды' }).check();
  await page.keyboard.press('Escape');
  await page.waitForURL(url => url.searchParams.get('common_tag_ids') === '2,1');
  await page.getByRole('article', { name: 'Астра' }).waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  assert.equal(requests.length, 1);

  await page.getByLabel('Локализация', { exact: true }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Архив' }).count(), 0);
  await page.getByRole('checkbox', { name: 'Корея' }).check();
  await page.getByRole('checkbox', { name: 'Европа' }).uncheck();
  await page.keyboard.press('Escape');
  await page.waitForURL(url => url.searchParams.get('localization_ids') === '2' && !url.searchParams.has('server_ids'));
  await page.getByLabel('Сервер', { exact: true }).click();
  assert.ok(await page.getByRole('checkbox', { name: 'Solar' }).isVisible());
  assert.equal(await page.getByRole('checkbox', { name: 'Starfall' }).count(), 0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await page.waitForURL(url => url.search === '');
  await page.getByRole('article', { name: 'Лин' }).waitFor();
  assert.ok(await page.getByLabel('Сервер', { exact: true }).isDisabled());
});

test('search ignores a slower response to an earlier name and can reset empty results', async t => {
  const page = await sitePage(t, { member: true });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await mockDirectory(page, async route => {
    const name = new URL(route.request().url()).searchParams.get('name') || '';
    if (name === 'Астра') await pending;
    return route.fulfill({ json: { data: roster.filter(character => character.name.includes(name)) } });
  });
  await page.goto(origin + '/characters');
  await page.getByRole('article', { name: 'Астра' }).waitFor();
  const search = page.getByRole('searchbox', { name: 'Имя персонажа' });
  const slow = page.waitForRequest(req => new URL(req.url()).searchParams.get('name') === 'Астра' && req.url().includes('/api/'));
  await search.fill('Астра');
  await slow;
  await search.fill('Лин');
  await page.getByRole('article', { name: 'Астра' }).waitFor({ state: 'detached' });
  const finished = page.waitForEvent('requestfinished', req => new URL(req.url()).searchParams.get('name') === 'Астра' && req.url().includes('/api/'));
  release();
  await finished;
  await page.getByRole('article', { name: 'Лин' }).waitFor();
  await search.fill('Неизвестный');
  await page.getByText('По этим фильтрам персонажей не найдено.').waitFor();
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await page.getByRole('article', { name: 'Астра' }).waitFor();
  assert.equal(await page.getByRole('article').count(), 2);
});

test('directory distinguishes a failed request, retry and an empty catalog', async t => {
  const page = await sitePage(t, { member: true });
  let requests = 0;
  await mockDirectory(page, route => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
      : route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/characters');
  await page.getByRole('alert').getByText('Не удалось загрузить персонажей.').waitFor();
  assert.equal(await page.getByText('В каталоге пока нет персонажей.').count(), 0);
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByText('В каталоге пока нет персонажей.').waitFor();
  assert.equal(requests, 2);
});

test('server-only links restore the localization and long names and tags fit a narrow screen', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  const name = 'ОченьДлинноеИмя'.repeat(4);
  const manyTags = Array.from({ length: 12 }, (_, index) => ({
    id: index + 20,
    name: 'Тег' + index,
    slug: 'tag-' + index,
  }));
  await mockDirectory(page, route => route.fulfill({ json: { data: [{
    ...roster[0],
    name,
    guild: { id: 8, name },
    game_classes: [{ id: 5, name }],
    tags: manyTags,
  }] } }));
  await page.goto(origin + '/characters?server_ids=10');
  const card = page.getByRole('article', { name });
  await card.waitFor();
  await page.waitForURL(url => url.searchParams.get('localization_ids') === '1');
  assert.match(await page.getByLabel('Сервер', { exact: true }).innerText(), /Starfall/);
  await card.getByText('+2', { exact: true }).waitFor();
  assert.equal(await card.getByLabel('Теги персонажа').locator(':scope > *').count(), 11);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('guests return through login and the main domain links to game selection', async t => {
  const guest = await sitePage(t);
  await guest.goto(origin + '/characters?name=Echo');
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/characters?name=Echo');

  const main = await sitePage(t, { mode: 'main', member: true });
  let requests = 0;
  main.on('request', req => {
    if (/\/api\/v1\/games\/\d+\/characters/.test(req.url())) requests++;
  });
  await main.goto(origin + '/characters');
  await main.getByRole('link', { name: 'Выбрать игру' }).click();
  await main.waitForURL('**/games');
  assert.equal(requests, 0);
});

test('catalog cards open the profile with the home header and navigation and return to the filtered list', async t => {
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, guild_ids: [8],
    } }));
    await mockDirectory(page);
    const profile = {
      ...roster[0],
      tags: Array.from({ length: 12 }, (_, i) => ({ id: i + 10, name: 'Роль ' + i, slug: 'role-' + i })),
    };
    await page.route('**/api/v1/games/4/characters/41', route => route.fulfill({ json: profile }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = element => element.evaluate(node => {
      const style = getComputedStyle(node);
      return [node.clientWidth, style.backgroundColor, style.color, style.borderColor];
    });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;

    await page.goto(origin + '/characters?name=Астра');
    await page.getByRole('article', { name: 'Астра' }).getByRole('link', { name: 'Астра' }).click();
    const region = page.getByRole('region', { name: 'Профиль персонажа', exact: true });
    await region.getByRole('heading', { name: 'Астра', level: 1 }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
      assert.ok(await sidebar.getByRole('link', { name: 'Журнал гильдии' }).isVisible());
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const drawer = page.getByRole('dialog', { name: 'Меню' });
      await drawer.getByRole('link', { name: 'Журнал гильдии' }).waitFor();
      await drawer.getByLabel('Закрыть').click();
      await drawer.waitFor({ state: 'hidden' });
    }
    assert.ok(await region.getByText('Основной персонаж').isVisible());
    await region.locator('img').first().evaluate(img => img.decode());
    assert.equal(await region.locator('img').first().getAttribute('src'), profile.avatar_url);
    assert.deepEqual((await region.locator('dd').allTextContents()).map(s => s.trim()), ['Европа', 'Starfall', 'Север']);
    assert.equal(await region.getByRole('link', { name: 'Север' }).getAttribute('href'), '/guilds/8/info');
    assert.ok(await region.getByRole('region', { name: 'Классы' }).getByText('Маг').isVisible());
    assert.equal(await region.getByLabel('Теги персонажа').locator(':scope > *').count(), 12);
    assert.equal(await region.getByRole('button', { name: 'Пригласить в гильдию' }).count(), 0);
    await region.getByRole('link', { name: 'Каталог персонажей' }).click();
    await page.getByRole('article', { name: 'Астра' }).waitFor();
    assert.equal(await page.getByRole('searchbox').inputValue(), 'Астра');
  }
});

test('a sparse profile fits a small screen and does not offer guild actions without permission', async t => {
  const page = await sitePage(t, { member: true, width: 320 });
  const name = 'ДлинноеИмя'.repeat(5);
  const guildsLoaded = page.waitForResponse(res => res.url().includes('/user/guilds?game_id=4'));
  await page.route('**/api/v1/games/4/characters/42', route => route.fulfill({
    json: { data: { id: 42, name, avatar_url: '/missing-profile.webp', is_main: false, guild: null } },
  }));
  await page.route('**/missing-profile.webp', route => route.fulfill({ status: 404 }));
  await page.goto(origin + '/characters/42');
  await guildsLoaded;
  const main = page.getByRole('main');
  await main.getByRole('heading', { name, exact: true }).waitFor();
  await main.getByText('ДЛ', { exact: true }).waitFor();
  assert.ok(await main.getByText('Без гильдии').isVisible());
  assert.equal(await main.getByRole('heading', { name: /Классы|Теги/ }).count(), 0);
  assert.equal(await main.getByText('Основной персонаж').count(), 0);
  assert.equal(await main.getByRole('button', { name: 'Пригласить в гильдию' }).count(), 0);
  assert.equal(await main.getByRole('link', { name: 'Каталог персонажей' }).getAttribute('href'), '/characters');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('only eligible guilds can be selected for an invitation and an error can be retried', async t => {
  const page = await sitePage(t, { member: true, width: 390 });
  await page.route('**/api/v1/games/4/characters/42', route => route.fulfill({ json: roster[1] }));
  await page.route('**/api/v1/user/guilds?game_id=4', route => route.fulfill({ json: { data: [
    { id: 7, name: 'Запад', can_invite: false },
    { id: 8, name: 'Север', can_invite: true },
    { id: 9, name: 'Восток', can_invite: true },
  ] } }));
  const attempts = [];
  await page.route('**/api/v1/guilds/9/invitations', route => {
    attempts.push(route.request().postDataJSON());
    return attempts.length === 1
      ? route.fulfill({ status: 422, json: { message: 'Проверьте приглашение.' } })
      : route.fulfill({ json: { data: { id: 1 } } });
  });

  await page.goto(origin + '/characters/42');
  const invite = page.getByRole('button', { name: 'Пригласить в гильдию' });
  await invite.click();
  const dialog = page.getByRole('dialog', { name: 'Приглашение в гильдию' });
  const send = dialog.getByRole('button', { name: 'Отправить приглашение' });
  assert.ok(await send.isDisabled());
  await dialog.getByRole('combobox', { name: 'Гильдия' }).click();
  const list = page.getByRole('listbox');
  assert.deepEqual((await list.getByRole('option').allTextContents()).map(s => s.trim()), ['Север', 'Восток']);
  await list.getByRole('option', { name: 'Восток' }).click();
  await send.click();
  await dialog.getByRole('alert').getByText('Проверьте приглашение.').waitFor();
  await send.click();
  await dialog.getByRole('status').getByText('Приглашение отправлено.').waitFor();
  assert.ok(await send.isDisabled());
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(attempts, [{ character_id: 42 }, { character_id: 42 }]);
});

test('a single eligible guild can invite with the reviewed roster history', async t => {
  const page = await sitePage(t, { member: true });
  await page.route('**/api/v1/games/4/characters/42', route => route.fulfill({ json: roster[1] }));
  await page.route('**/api/v1/user/guilds?game_id=4', route => route.fulfill({ json: { data: [
    { id: 8, name: 'Север', can_invite: true, can_link_shadow_members: true },
  ] } }));
  await page.route('**/api/v1/guilds/8/shadow-matches/42', route => route.fulfill({
    json: { data: [{ id: 55, name: 'Лин', classes: [], joined_at: null }] },
  }));
  await page.route('**/55/claim-link', route => route.fulfill({ json: {
    conflicts_version: 'rev-1',
    conflicts: { name: { label: 'Имя', shadow: 'Старое', target: 'Лин' } },
  } }));
  const sent = [];
  await page.route('**/api/v1/guilds/8/invitations', route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: { id: 1 } } });
  });
  await page.goto(origin + '/characters/42');
  const invite = page.getByRole('button', { name: 'Пригласить в гильдию' });
  await invite.click();
  const dialog = page.getByRole('dialog');
  const send = dialog.getByRole('button', { name: 'Отправить приглашение' });
  await dialog.getByText('Север', { exact: true }).waitFor();
  await dialog.getByRole('combobox', { name: 'Карточка в прежнем составе' }).click();
  await page.getByRole('option', { name: /#55/ }).click();
  const resolution = dialog.getByRole('radio', { name: /Из карточки игрока/ });
  await resolution.waitFor();
  assert.ok(await send.isDisabled());
  await resolution.check();
  await send.click();
  await dialog.getByText('Приглашение отправлено.').waitFor();
  assert.deepEqual(sent, [{
    character_id: 42, shadow_character_id: 55, conflicts_version: 'rev-1', resolutions: { name: 'target' },
  }]);
});

test('profile load failures can be retried, a missing profile is identified, and guests return through login', async t => {
  const page = await sitePage(t, { member: true });
  let attempts = 0;
  await page.route('**/api/v1/games/4/characters/41', route => {
    attempts++;
    return attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: roster[0] });
  });
  await page.goto(origin + '/characters/41');
  await page.getByRole('alert').getByText('Не удалось загрузить профиль').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('heading', { name: 'Астра' }).waitFor();
  await page.route('**/api/v1/games/4/characters/404', route => route.fulfill({ status: 404, json: {} }));
  await page.goto(origin + '/characters/404');
  await page.getByRole('heading', { name: 'Персонаж не найден' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Повторить' }).count(), 0);
  const guest = await sitePage(t);
  await guest.goto(origin + '/characters/41');
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/characters/41');
});
