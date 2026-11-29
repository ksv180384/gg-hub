import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const journalPath = '/guilds/8/posts';
const api = '**/api/v1/guilds/8/';
const postLists = /\/api\/v1\/guilds\/8\/posts(?:\/pending|\?filter=blocked)?$/;
const guildName = 'Северный ветер';
const post = {
  id: 21,
  title: 'Итоги осады',
  author_name: 'Golas',
  preview: '<p>Собрали заметки участников осады.</p>',
  published_at_guild: '2026-03-17T12:00:00Z',
  published_at_global: '2026-03-14T12:00:00Z',
  updated_at: '2026-03-20T12:00:00Z',
  views_count: 4,
  comments_count: 3,
};

function settings(page, moderator = false) {
  return page.route(api + 'settings', route => route.fulfill({ json: {
    data: { id: 8, name: guildName, my_permission_slugs: moderator ? ['publikovat-post'] : [] },
  } }));
}

function appearance(locator) {
  return locator.evaluate(element => [element.clientWidth, getComputedStyle(element).backgroundColor]);
}

test('members see the home layout and guild publication dates, links and authored previews', async t => {
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']]) {
    const page = await sitePage(t, { width, member: true });
    await page.route('**/api/v1/user', route => route.fulfill({ json: {
      id: 9, name: 'Участник', email: 'member@example.test', theme_preference: theme, guild_ids: [8],
    } }));
    await settings(page);
    let moderationRequests = 0;
    await page.route(postLists, route => {
      if (!route.request().url().endsWith(journalPath)) moderationRequests++;
      return route.fulfill({ json: { data: [
        post,
        {
          ...post,
          id: 22,
          title: 'Карта',
          preview: '<p><img src="/map.png" alt="Карта осады"></p>',
          published_at_guild: null,
        },
      ] } });
    });
    await page.route('**/map.png', route => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
    }));
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + journalPath);
    const feed = page.getByRole('region', { name: 'Журнал гильдии' });
    const cards = feed.getByRole('article');
    await cards.nth(1).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) {
      assert.deepEqual(await appearance(sidebar), homeSidebar);
    } else {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      const menu = page.getByRole('dialog', { name: 'Меню' });
      assert.equal(await menu.getByRole('link', { name: 'Журнал гильдии' }).getAttribute('href'), journalPath);
      await menu.getByLabel('Закрыть').click();
      await menu.waitFor({ state: 'hidden' });
    }
    assert.equal(await feed.getByRole('link', { name: 'О гильдии «' + guildName + '»' }).getAttribute('href'), '/guilds/8/info');
    assert.equal(await cards.count(), 2);
    assert.equal(await cards.first().getByRole('link', { name: post.title }).getAttribute('href'), journalPath + '/21');
    assert.equal(await cards.first().getByRole('link', { name: '3 комментария' }).getAttribute('href'), journalPath + '/21#comments');
    assert.equal(await cards.first().locator('time').getAttribute('datetime'), post.published_at_guild);
    assert.equal(await cards.nth(1).locator('time').getAttribute('datetime'), post.updated_at);
    assert.ok(await cards.first().getByText('Golas', { exact: true }).isVisible());
    assert.ok(await cards.first().getByText('Собрали заметки участников осады.').isVisible());
    assert.ok(await cards.nth(1).getByRole('link', { name: 'Открыть пост' }).getByRole('img', { name: 'Карта осады' }).isVisible());
    assert.equal(await cards.locator('iframe, video').count(), 0);
    assert.equal(await feed.getByRole('group').count(), 0);
    assert.equal(await feed.getByRole('combobox').count(), 0);
    assert.equal(moderationRequests, 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('moderators can switch queues on desktop and mobile, including while another queue is loading', async t => {
  for (const width of [1280, 320]) {
    const page = await sitePage(t, { width, member: true });
    await settings(page, true);
    const blocked = Promise.withResolvers();
    let blockedRequests = 0;
    await page.route(postLists, async route => {
      const url = new URL(route.request().url());
      let data = [post];
      if (url.pathname.endsWith('/pending')) {
        data = [{ ...post, id: 23, title: 'На согласовании' }];
      } else if (url.searchParams.get('filter') === 'blocked') {
        blockedRequests++;
        await blocked.promise;
        data = [{ ...post, id: 24, title: 'Снятый с публикации' }];
      }
      return route.fulfill({ json: { data } });
    });
    await page.goto(origin + journalPath);
    const feed = page.getByRole('region', { name: 'Журнал гильдии' });
    await feed.getByRole('heading', { name: post.title }).waitFor();
    const pending = /Ожидают публикации.*1/;
    async function choose(name) {
      if (width < 640) {
        await feed.getByRole('combobox', { name: 'Раздел журнала' }).click();
        await page.getByRole('option', { name }).click();
      } else {
        await feed.getByRole('button', { name }).click();
      }
    }
    assert.equal(blockedRequests, 0);
    await choose(pending);
    await feed.getByRole('heading', { name: 'На согласовании' }).waitFor();
    await choose('Заблокированные');
    await feed.getByText('Загрузка постов…').waitFor({ state: 'attached' });
    await choose('Опубликованные');
    await feed.getByRole('heading', { name: post.title }).waitFor();
    const finished = page.waitForEvent('requestfinished', request => request.url().includes('filter=blocked'));
    blocked.resolve();
    await finished;
    assert.equal(await feed.getByRole('heading', { name: 'Снятый с публикации' }).count(), 0);
    await choose('Заблокированные');
    await feed.getByRole('heading', { name: 'Снятый с публикации' }).waitFor();
    assert.equal(await feed.getByRole('link', { name: 'Читать пост' }).getAttribute('href'), journalPath + '/24');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('errors can be retried independently and each empty section is identified', async t => {
  const page = await sitePage(t, { member: true });
  await settings(page, true);
  const attempted = new Set();
  await page.route(postLists, route => {
    const url = route.request().url();
    if (attempted.has(url)) return route.fulfill({ json: { data: [] } });
    attempted.add(url);
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto(origin + journalPath);
  const feed = page.getByRole('region', { name: 'Журнал гильдии' });
  for (const [label, empty] of [
    ['Опубликованные', 'В журнале гильдии пока нет постов.'],
    ['Ожидают публикации', 'Нет постов, ожидающих публикации.'],
    ['Заблокированные', 'Нет заблокированных постов.'],
  ]) {
    await feed.getByRole('button', { name: label }).click();
    await feed.getByRole('alert').waitFor();
    assert.equal(await feed.getByText(empty).count(), 0);
    await feed.getByRole('button', { name: 'Повторить' }).click();
    await feed.getByText(empty).waitFor();
    assert.equal(await feed.getByRole('article').count(), 0);
  }
});

test('guests return through sign-in and nonmembers cannot view private posts', async t => {
  const guest = await sitePage(t);
  let guestRequests = 0;
  guest.on('request', request => {
    if (request.url().includes('/api/v1/guilds/8/')) guestRequests++;
  });
  await guest.goto(origin + journalPath);
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(new URL(guest.url()).searchParams.get('redirect'), journalPath);
  assert.equal(guestRequests, 0);

  const member = await sitePage(t, { member: true });
  await member.route(api + 'settings', route => route.fulfill({ status: 404, json: {} }));
  let postRequests = 0;
  member.on('request', request => {
    if (request.url().includes('/api/v1' + journalPath)) postRequests++;
  });
  await member.goto(origin + journalPath);
  await member.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  assert.equal(new URL(member.url()).pathname, journalPath);
  assert.equal(postRequests, 0);
});

test('only video playback records a guild view and updates the card once', async t => {
  const page = await sitePage(t, { member: true });
  await settings(page);
  const player = 'https://www.youtube.com/embed/abcd?enablejsapi=1';
  await page.route(player, route => route.fulfill({ contentType: 'text/html', body: '<p>Player</p>' }));
  await page.route(api + 'posts', route => route.fulfill({ json: { data: [{
    ...post, preview: '<iframe src="' + player + '"></iframe>',
  }] } }));
  let views = 0;
  await page.route(api + 'posts/21/view', route => {
    assert.equal(route.request().method(), 'POST');
    views++;
    return route.fulfill({ json: { recorded: true } });
  });
  await page.goto(origin + journalPath);
  const card = page.getByRole('article');
  const frame = card.frameLocator('iframe').getByText('Player');
  await frame.waitFor();
  assert.ok(await card.getByLabel('Просмотры: 4').isVisible());
  assert.equal(views, 0);
  await frame.evaluate(() => {
    for (const playerState of [2, 1, 1]) {
      parent.postMessage({ event: 'infoDelivery', info: { playerState } }, '*');
    }
  });
  await card.getByLabel('Просмотры: 5').waitFor();
  assert.equal(views, 1);
});
