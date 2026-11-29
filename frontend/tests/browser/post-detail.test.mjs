import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const post = {
  id: 27,
  title: 'Как прошла осада',
  body: '<p>Записки разведчика.</p><p><img src="/map-test.png" alt="Карта осады"></p>',
  game_id: 4,
  game_slug: 'tl',
  author_name: 'Астра',
  published_at_guild: '2026-03-17T16:00:00Z',
  published_at_global: '2026-03-14T10:00:00Z',
  status_guild: 'published',
  status_global: 'published',
  views_count: 8,
  comments_count: 11,
};
const characters = [{ id: 43, name: 'Лин' }, { id: 51, name: 'Golas' }];
const message = {
  id: 12, post_id: 27, user_id: 17, author_name: 'Астра', body: 'Первое сообщение',
  created_at: post.published_at_global, depth: 0, parent_id: null, children: [],
};
const pathFor = guild => (guild ? '/guilds/8' : '') + '/posts/27';
const root = '**/api/v1';

async function fixture(page, { guild = false, permissions = [], item = post, authors = characters } = {}) {
  const path = pathFor(guild);
  await page.route(root + '/guilds/8/settings', route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', my_permission_slugs: permissions, my_characters: authors,
  } } }));
  await page.route(root + '/characters?game_id=4', route => route.fulfill({ json: { data: authors } }));
  await page.route(root + path, route => route.fulfill({ json: { data: item } }));
  await page.route(root + path + '/comments', route => route.fulfill({ json: { data: [message] } }));
  await page.route('**/map-test.png', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240"><rect width="480" height="240" fill="silver"/></svg>',
  }));
  return path;
}

test('public and guild posts share the reading layout, render authored media and keep the correct publication dates', async t => {
  for (const [guild, width] of [[false, 1440], [true, 390]]) {
    const page = await sitePage(t, { member: true, width, posts: [post] });
    await page.route(root + '/user', route => route.fulfill({ json: {
      id: 9, email: 'member@example.test', guild_ids: [8], theme_preference: guild ? 'light' : 'dark',
    } }));
    const path = await fixture(page, { guild });
    await page.goto(origin);
    const feed = page.getByRole('region', { name: 'Публикации сообщества' });
    await feed.getByRole('heading', { name: post.title }).waitFor();
    const header = page.getByRole('banner');
    const appearance = node => node.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor]);
    const homeHeader = await appearance(header);
    if (guild) await page.goto(origin + path);
    else await feed.getByRole('link', { name: post.title }).click();
    const article = page.getByRole('article');
    await article.getByRole('heading', { name: post.title, level: 1 }).waitFor();
    assert.equal(await article.locator('time').getAttribute('datetime'), guild ? post.published_at_guild : post.published_at_global);
    assert.deepEqual(await appearance(header), homeHeader);
    assert.equal(await page.getByRole('main').getByRole('link', { name: guild ? 'В журнал гильдии' : 'В журнал', exact: true }).getAttribute('href'), guild ? '/guilds/8/posts' : '/');
    await article.getByRole('img', { name: 'Карта осады' }).click();
    const preview = page.getByRole('dialog');
    await preview.getByRole('img', { name: 'Карта осады' }).waitFor();
    await page.keyboard.press('Escape');
    await preview.waitFor({ state: 'hidden' });
    await article.getByRole('link', { name: 'Комментарии: 1' }).click();
    await page.waitForURL('**' + path + '#comments');
    await page.getByRole('region', { name: 'Комментарии' }).getByText('Первое сообщение').waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Модерация гильдии' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('on both routes the visible character signs roots and replies, and own messages can be edited and deleted', async t => {
  for (const guild of [false, true]) {
    const page = await sitePage(t, { member: true, width: guild ? 1440 : 390 });
    const path = await fixture(page, { guild });
    const storage = guild ? 'guild:comment_character:8' : 'global:comment_character';
    await page.addInitScript(key => localStorage.setItem(key, '51'), storage);
    const records = [structuredClone(message)];
    const writes = [];
    await page.route(root + path + '/comments', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { data: records } });
      const payload = route.request().postDataJSON();
      writes.push(payload);
      const created = {
        ...message, ...payload, id: 20 + writes.length, user_id: 9,
        author_name: characters.find(c => c.id === payload.character_id).name,
        children: [], depth: payload.parent_id ? 1 : 0,
      };
      if (payload.parent_id) records[0].children.push(created);
      else records.push(created);
      return route.fulfill({ json: { data: created } });
    });
    await page.route(root + path + '/comments/21', route => {
      if (route.request().method() === 'PUT') {
        records[1].body = route.request().postDataJSON().body;
        return route.fulfill({ json: { data: records[1] } });
      }
      assert.equal(route.request().method(), 'DELETE');
      records.splice(1, 1);
      return route.fulfill({ status: 204 });
    });
    await page.goto(origin + path + '#comment-12');
    const discussion = page.getByRole('region', { name: 'Комментарии' });
    const picker = discussion.getByRole('combobox', { name: 'От имени персонажа' });
    assert.equal((await picker.innerText()).trim(), 'Golas');
    const form = discussion.getByRole('form', { name: 'Новый комментарий' });
    const draft = form.getByRole('textbox');
    await draft.fill('Мой комментарий');
    await form.getByRole('button', { name: 'Отправить' }).click();
    const own = discussion.locator('#comment-21');
    await own.getByText('Мой комментарий').waitFor();
    await draft.fill('Отдельный черновик');
    const thread = discussion.locator('#comment-12');
    assert.equal(await thread.getByRole('button', { name: 'Удалить' }).count(), 0);
    await thread.getByRole('button', { name: 'Ответить' }).click();
    await picker.click();
    await page.getByRole('option', { name: 'Лин' }).click();
    await draft.fill('Ответ участнику');
    await form.getByRole('button', { name: 'Отправить' }).click();
    await thread.locator('.reply-branch').getByText('Ответ участнику').waitFor();
    assert.equal(await draft.inputValue(), 'Отдельный черновик');
    assert.deepEqual(writes, [
      { body: 'Мой комментарий', character_id: 51 },
      { body: 'Ответ участнику', character_id: 43, parent_id: 12 },
    ]);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), storage), '43');
    await thread.getByRole('button', { name: 'Свернуть ответы' }).click();
    assert.equal(await thread.getByRole('list').count(), 0);
    await thread.getByRole('button', { name: 'Развернуть ответы' }).click();
    await thread.getByRole('list').waitFor();
    await own.getByRole('button', { name: 'Редактировать' }).click();
    await own.getByRole('textbox').fill('Исправленный текст');
    await own.getByRole('button', { name: 'Сохранить' }).click();
    await own.getByText('Исправленный текст').waitFor();
    await own.getByRole('button', { name: 'Удалить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
    await own.getByRole('button', { name: 'Удалить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
    await own.waitFor({ state: 'detached' });
    await page.getByRole('article').getByRole('link', { name: 'Комментарии: 2' }).waitFor();
  }
});

test('guests read public comments and return through login while the guild post requires membership', async t => {
  const guest = await sitePage(t);
  const path = await fixture(guest);
  let characterRequests = 0;
  guest.on('request', req => {
    if (req.url().includes('/api/v1/characters')) characterRequests++;
  });
  await guest.goto(origin + path);
  const discussion = guest.getByRole('region', { name: 'Комментарии' });
  await discussion.getByText(message.body).waitFor();
  assert.equal(await discussion.getByRole('form').count(), 0);
  assert.equal(await discussion.getByRole('button', { name: 'Ответить' }).count(), 0);
  const login = new URL(await discussion.getByRole('link', { name: 'Войдите' }).getAttribute('href'), origin);
  assert.equal(login.searchParams.get('redirect'), path);
  assert.equal(characterRequests, 0);

  await guest.goto(origin + pathFor(true));
  await guest.waitForURL(url => url.pathname === '/login');
  assert.equal(new URL(guest.url()).searchParams.get('redirect'), pathFor(true));

  const member = await sitePage(t, { member: true });
  const privatePath = await fixture(member, { guild: true, item: { ...post, status_guild: 'pending' } });
  await member.goto(origin + privatePath);
  await member.waitForURL(url => url.pathname === '/guilds/8/posts');
  assert.equal(await member.getByRole('region', { name: 'Комментарии' }).count(), 0);
});

test('guild moderation uses guild status and keeps the post and discussion visible after a failed action', async t => {
  const page = await sitePage(t, { member: true });
  const item = { ...post, status_guild: 'pending', status_guild_label: 'Ожидает публикации' };
  const path = await fixture(page, { guild: true, item, permissions: ['publikovat-post'] });
  const actions = [];
  await page.route(root + path + '/*', route => {
    const action = new URL(route.request().url()).pathname.split('/').at(-1);
    if (action === 'comments') return route.fallback();
    actions.push(action);
    if (actions.length === 1) return route.fulfill({ status: 503, json: { message: 'Попробуйте снова' } });
    const statuses = { publish: 'published', block: 'blocked', unblock: 'published', reject: 'rejected' };
    return route.fulfill({ json: { data: { ...item, status_guild: statuses[action] } } });
  });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Опубликовать' }).click();
  await main.getByRole('alert').getByText('Попробуйте снова').waitFor();
  await main.getByRole('region', { name: 'Комментарии' }).getByText(message.body).waitFor();
  await main.getByRole('button', { name: 'Опубликовать' }).click();
  await main.getByRole('button', { name: 'Опубликовать' }).waitFor({ state: 'hidden' });
  await main.getByRole('button', { name: 'Заблокировать', exact: true }).click();
  await main.getByRole('button', { name: 'Разблокировать' }).click();
  await main.getByRole('button', { name: 'Заблокировать', exact: true }).waitFor();
  await page.reload();
  await main.getByRole('button', { name: 'Отклонить' }).click();
  await main.getByRole('button', { name: 'Отклонить' }).waitFor({ state: 'hidden' });
  assert.deepEqual(actions, ['publish', 'publish', 'block', 'unblock', 'reject']);

  await fixture(page, {
    guild: true, item: { ...post, status_global: 'blocked', status_guild: 'blocked' }, permissions: ['publikovat-post'],
  });
  await page.reload();
  await main.getByRole('heading', { name: 'Модерация гильдии' }).waitFor();
  assert.equal(await main.getByRole('button', { name: 'Разблокировать' }).count(), 0);
});

test('unavailable characters and a failed comments request do not prevent reading the post', async t => {
  const page = await sitePage(t, { member: true });
  const path = await fixture(page, { authors: [] });
  await page.route(root + path + '/comments', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  const article = page.getByRole('article');
  await article.getByRole('link', { name: 'Комментарии: 11' }).waitFor();
  const discussion = page.getByRole('region', { name: 'Комментарии' });
  await discussion.getByRole('alert').waitFor();
  await discussion.getByRole('button', { name: 'Повторить' }).click();
  await discussion.getByText(message.body).waitFor();
  await discussion.getByText('Нет доступных персонажей для отправки комментария.').waitFor();
  assert.equal(await discussion.getByRole('form').count(), 0);
  await article.getByRole('link', { name: 'Комментарии: 1' }).waitFor();
});

test('authored video keeps its player, width, alignment and position between paragraphs on either screen', async t => {
  const src = 'https://vk.com/video_ext.php?oid=-10&id=123&js_api=1';
  for (const [guild, width] of [[false, 1440], [true, 320]]) {
    const page = await sitePage(t, { member: true, width });
    const path = await fixture(page, {
      guild,
      item: {
        ...post,
        body: '<p>До видео</p><div data-video-embed="" data-align="right" style="max-width: 360px; margin-left: auto; margin-right: 0">'
          + '<iframe title="Видео с осады" src="' + src.replaceAll('&', '&amp;') + '"></iframe></div><p>После видео</p>',
      },
    });
    await page.goto(origin + path);
    const article = page.getByRole('article');
    const frame = article.locator('iframe[title="Видео с осады"]');
    await frame.waitFor();
    assert.equal(await frame.getAttribute('src'), src);
    const bounds = await frame.boundingBox();
    const before = await article.getByText('До видео', { exact: true }).boundingBox();
    const after = await article.getByText('После видео', { exact: true }).boundingBox();
    assert.ok(Math.abs(bounds.width - Math.min(360, before.width)) <= 1);
    assert.ok(Math.abs(bounds.x + bounds.width - before.x - before.width) <= 1);
    assert.ok(Math.abs(bounds.height - bounds.width * 9 / 16) <= 1);
    assert.ok(bounds.y >= before.y + before.height - 1);
    assert.ok(after.y >= bounds.y + bounds.height - 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('canonical public links keep the query and the targeted comment', async t => {
  const page = await sitePage(t);
  const path = await fixture(page);
  await page.goto(origin + '/posts/0027?from=journal#comment-12');
  await page.waitForURL(url => url.pathname === path && url.search === '?from=journal' && url.hash === '#comment-12');
  await page.locator('#comment-12.comment-item--highlight').waitFor();
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), origin + path);
});
