import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/applications/list/14';
const api = '**/api/v1/guilds/8/applications/14';
const review = 'podtverzdenie-ili-otklonenie-zaiavok';
const entry = {
  id: 14,
  guild_id: 8,
  guild: { id: 8, name: 'Северный ветер' },
  character_id: 41,
  character: {
    id: 41,
    name: 'Астра',
    game: { id: 4, name: 'Throne and Liberty' },
    game_classes: [{ id: 5, name: 'Mage', name_ru: 'Маг' }],
  },
  kind: 'application',
  status: 'pending',
  form_data: { 4: '["Походы","Рейды"]' },
  form_field_labels: { 4: 'Интересы' },
  form_field_types: { 4: 'multiselect' },
  likes_count: 2,
  dislikes_count: 0,
  my_vote: null,
  created_at: '2026-03-14T15:46:00Z',
};
const invitation = {
  ...entry,
  kind: 'invitation',
  status: 'invitation',
  invited_by_character: { id: 12, name: 'Альтаир' },
  form_data: {},
};

async function setup(page, record = entry, permissions = [review], theme = 'dark') {
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Офицер', email: 'member@example.test', guild_ids: [8], theme_preference: theme, timezone: 'Asia/Tokyo',
  } }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ json: {
    data: { ...entry.guild, my_permission_slugs: permissions },
  } }));
  await page.route(api, route => route.fulfill({ json: record }));
  await page.route(api + '/comments', route => route.fulfill({ json: {
    data: [{
      id: 5, user_id: 11, body: 'Когда выходим в рейд?', author_name: 'Лин',
      depth: 0, children: [], created_at: entry.created_at,
    }],
    meta: { default_character_id: 74, my_characters: [{ id: 74, name: 'Golas' }] },
  } }));
}

test('guild detail matches the home shell and displays character, questionnaire and discussion in both themes', async t => {
  for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
    const page = await sitePage(t, { member: true, width });
    await setup(page, entry, [review], theme);
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = el => el.evaluate(node => [node.clientWidth, getComputedStyle(node).backgroundColor]);
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    await page.goto(origin + path);
    const main = page.getByRole('main');
    await main.getByRole('heading', { level: 1, name: 'Астра' }).waitFor();
    assert.deepEqual(await appearance(header), homeHeader);
    if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
    for (const label of ['Заявка', 'На рассмотрении', 'Маг', 'Throne and Liberty']) {
      assert.ok(await main.getByText(label, { exact: true }).isVisible());
    }
    assert.match(await main.locator('time[datetime="2026-03-14T15:46:00Z"]').first().innerText(), /15\.03\.2026,? 00:46/);
    assert.equal(await main.getByRole('link', { name: 'Северный ветер' }).getAttribute('href'), '/guilds/8/info');
    const answers = main.getByRole('region', { name: 'Ответы анкеты' });
    assert.ok(await answers.getByText('Рейды', { exact: true }).isVisible());
    const comments = main.getByRole('region', { name: 'Комментарии' });
    await comments.getByText('Когда выходим в рейд?', { exact: true }).waitFor();
    assert.ok(await comments.getByRole('form').getByText('Golas', { exact: true }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('a reader can change and remove a vote without getting review controls or losing answers', async t => {
  const page = await sitePage(t, { member: true });
  const calls = [];
  await setup(page, entry, []);
  await page.route(api + '/vote', route => {
    const method = route.request().method();
    const vote = method === 'DELETE' ? null : route.request().postDataJSON().vote;
    calls.push([method, vote]);
    return route.fulfill({ json: {
      likes_count: vote === 'like' ? 3 : 2, dislikes_count: vote === 'dislike' ? 1 : 0, my_vote: vote,
    } });
  });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  const like = main.getByRole('button', { name: 'Поставить лайк' });
  const dislike = main.getByRole('button', { name: 'Поставить дизлайк' });
  await like.waitFor();
  assert.equal(await main.getByRole('button', { name: /Принять|Отклонить|Отозвать/ }).count(), 0);
  await like.click();
  await like.getByText('3', { exact: true }).waitFor();
  assert.equal(await like.getAttribute('aria-pressed'), 'true');
  await dislike.click();
  await dislike.getByText('1', { exact: true }).waitFor();
  assert.equal(await like.getAttribute('aria-pressed'), 'false');
  await dislike.click();
  await dislike.getByText('0', { exact: true }).waitFor();
  assert.equal(await dislike.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(calls, [['POST', 'like'], ['POST', 'dislike'], ['DELETE', null]]);
  assert.ok(await main.getByText('Интересы', { exact: true }).isVisible());
  await setup(page, invitation, []);
  await page.reload();
  await main.getByText('Ожидает ответа', { exact: true }).waitFor();
  assert.equal(await main.getByRole('button', { name: /Принять|Отклонить|Отозвать/ }).count(), 0);
});

test('guild decisions respect permission to transfer, preserve detail data and allow retry', async t => {
  const shadow = { ...entry, shadow_character_id: 37 };
  const transfer = { shadow_character_id: 37, conflicts_version: 'v1', resolutions: {} };
  for (const [record, permissions, action, endpoint, status, label, payload] of [
    [entry, [review], 'Принять заявку', 'approve', 'approved', 'Принята', {}],
    [entry, [review], 'Отклонить', 'reject', 'rejected', 'Отклонена', {}],
    [shadow, [review], 'Принять без переноса', 'approve', 'approved', 'Принята', {}],
    [shadow, [review, 'link-shadow-members'], 'Принять и связать', 'approve', 'approved', 'Принята', transfer],
    [invitation, [review], 'Отозвать приглашение', 'revoke-invitation', 'revoked', 'Отозвано гильдией', {}],
  ]) {
    const page = await sitePage(t, { member: true, width: 390 });
    await setup(page, record, permissions);
    await page.route('**/shadow-members/37/claim-link', route => route.fulfill({ json: {
      conflicts_version: 'v1', conflicts: {},
    } }));
    const calls = [];
    await page.route(api + '/' + endpoint, route => {
      calls.push(route.request().postDataJSON());
      return calls.length === 1
        ? route.fulfill({ status: 422, json: { message: 'Повторите попытку' } })
        : route.fulfill({ json: {
          id: 14, guild_id: 8, status, reviewed_at: '2026-03-15T10:00:00Z',
          revoked_by_character: status === 'revoked' ? { id: 13, name: 'Руна' } : null,
          likes_count: 0, my_vote: null,
        } });
    });
    await page.goto(origin + path);
    const main = page.getByRole('main');
    const button = main.getByRole('button', { name: action, exact: true });
    await button.waitFor();
    if (!permissions.includes('link-shadow-members')) {
      assert.equal(await main.getByRole('button', { name: 'Принять и связать' }).count(), 0);
    }
    await button.click();
    await main.getByRole('alert').getByText('Повторите попытку').waitFor();
    await button.click();
    await main.getByText(label, { exact: true }).waitFor();
    assert.deepEqual(calls, [payload, payload]);
    assert.equal(await main.getByRole('button', { name: /Принять|Отклонить|Отозвать/ }).count(), 0);
    assert.ok(await main.getByText('Маг', { exact: true }).isVisible());
    assert.ok(await main.getByText('Дата решения', { exact: true }).isVisible());
    assert.equal((await main.getByRole('button', { name: 'Поставить лайк' }).innerText()).trim(), '2');
    if (record.kind === 'application') {
      assert.ok(await main.getByText('Интересы', { exact: true }).isVisible());
      assert.ok(await main.getByText('Походы', { exact: true }).isVisible());
    } else {
      assert.ok(await main.getByText('Альтаир', { exact: true }).isVisible());
      assert.ok(await main.getByText('Руна', { exact: true }).isVisible());
    }
  }
});

test('private and missing guild records and temporary failures show the appropriate views', async t => {
  const page = await sitePage(t, { member: true });
  await setup(page);
  await page.route(api, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Повторить' }).click();
  await main.getByRole('heading', { level: 1, name: 'Астра' }).waitFor();
  await page.route(api, route => route.fulfill({ status: 404, json: {} }), { times: 1 });
  await page.reload();
  await main.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
  await page.route(api, route => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await page.reload();
  await page.waitForURL(url => url.pathname === '/guilds/8/applications');
  assert.equal(await main.getByRole('region', { name: 'Комментарии' }).count(), 0);
});
