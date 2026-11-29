import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const guild = { id: 8, name: 'Север' };
const game = { id: 4, name: 'Throne and Liberty' };
const character = { id: 22, name: 'Луна' };
const pollsUrl = '**/api/v1/user/polls*';
const eventsUrl = '**/api/v1/user/guild-calendar-events';
const notificationsUrl = '**/api/v1/notifications?page=*';
const panels = [
  ['Голосования', pollsUrl, 'Пока нет голосований.'],
  ['События сегодня', eventsUrl, 'Сегодня нет событий.'],
  ['Оповещения', notificationsUrl, 'Пока нет оповещений.'],
];

async function openPanel(page, name) {
  await page.getByRole('banner').getByRole('button', { name, exact: true }).click();
  const panel = page.getByRole('dialog', { name, exact: true });
  await panel.getByRole('heading', { name, exact: true }).waitFor();
  return panel;
}

for (const width of [1280, 320]) {
  test('header panels handle failures and empty collections at ' + width + 'px', async t => {
    const page = await sitePage(t, { width, member: true });
    const failed = new Set(panels.map(([, url]) => url));
    for (const [, url] of panels) {
      await page.route(url, route => route.fulfill(failed.has(url)
        ? { status: 503, json: { message: 'Сервис временно недоступен' } }
        : { json: { data: [] } }));
    }
    await page.goto(origin);
    for (const [name, url, emptyText] of panels) {
      const panel = await openPanel(page, name);
      await panel.getByRole('alert').waitFor();
      failed.delete(url);
      await panel.getByRole('button', { name: 'Повторить' }).click();
      await panel.getByText(emptyText).waitFor();
      const bounds = await panel.boundingBox();
      assert.ok(Math.abs(width - bounds.x - bounds.width) <= 1);
      if (width < 768) {
        assert.ok(Math.abs(bounds.x) <= 1 && bounds.y > 0);
        assert.ok(Math.abs(bounds.y + bounds.height - 860) <= 1);
      } else {
        assert.ok(bounds.x > width / 2 && bounds.y === 0);
      }
      await panel.getByRole('button', { name: 'Закрыть' }).click();
      await panel.waitFor({ state: 'hidden' });
    }
  });
}

test('poll drawer submits and withdraws votes as the chosen character and protects closed results', async t => {
  const page = await sitePage(t, { width: 375, member: true });
  const poll = {
    id: 5, guild_id: guild.id, guild, title: 'Начинаем осаду в субботу?',
    my_characters: [character, { id: 33, name: 'Golas' }], total_votes: 0,
    is_closed: false, is_anonymous: false, my_vote_option_id: null,
    options: [{ id: 1, text: 'В субботу', votes_count: 0, voters: [] }],
  };
  const closed = { ...poll, id: 6, title: 'Прошлый сбор', is_closed: true, is_anonymous: true };
  const votes = [];
  await page.route(pollsUrl, route => route.fulfill({ json: { data: [poll, closed] } }));
  await page.route('**/api/v1/guilds/8/polls/5', route => route.fulfill({ json: { data: poll } }));
  await page.route('**/api/v1/guilds/8/polls/5/vote', route => {
    const data = route.request().postDataJSON();
    votes.push([route.request().method(), data]);
    poll.my_vote_option_id = data.option_id ?? null;
    poll.my_vote_character_id = data.character_id;
    poll.total_votes = data.option_id ? 1 : 0;
    poll.options[0].votes_count = poll.total_votes;
    return route.fulfill({ json: {} });
  });
  await page.goto(origin);
  const panel = await openPanel(page, 'Голосования');
  const card = panel.getByRole('article', { name: poll.title });
  await card.getByRole('combobox', { name: 'Голосовать от имени' }).click();
  await page.getByRole('option', { name: 'Golas' }).click();
  await card.getByRole('button', { name: /В субботу/ }).click();
  await card.getByText('100%').waitFor();
  await card.getByRole('button', { name: 'Отозвать голос' }).click();
  await card.getByText('0%').waitFor();
  assert.deepEqual(votes, [
    ['POST', { option_id: 1, character_id: 33 }],
    ['DELETE', { character_id: 33 }],
  ]);
  const archive = panel.getByRole('article', { name: closed.title });
  assert.equal(await archive.getByRole('button', { name: /В субботу/ }).count(), 0);
  await card.getByRole('link', { name: guild.name }).click();
  await page.waitForURL('**/guilds/8/polls');
  await panel.waitFor({ state: 'hidden' });
});

test('today drawer shows events in local-time order and allows declining and undoing', async t => {
  const page = await sitePage(t, { width: 320, member: true });
  const starts = await page.evaluate(() => [18, 9].map(hour => {
    const date = new Date();
    date.setHours(hour, 0, 0, 0);
    return date.toISOString();
  }));
  const events = starts.map((starts_at, i) => ({
    id: i + 1, starts_at, guild, guild_id: 8, game, title: i ? 'Сбор группы' : 'Рейд', my_declined: false,
  }));
  await page.route(eventsUrl, route => route.fulfill({ json: { data: events } }));
  let attempts = 0;
  await page.route('**/api/v1/guilds/8/events/2/decline', route => {
    if (++attempts === 1) return route.fulfill({ status: 422, json: { message: 'Попробуйте ещё раз.' } });
    events[1].my_declined = !events[1].my_declined;
    return route.fulfill({ json: events[1] });
  });
  await page.goto(origin);
  const panel = await openPanel(page, 'События сегодня');
  const first = panel.getByRole('listitem').first();
  await first.getByRole('heading', { name: 'Сбор группы' }).waitFor();
  assert.deepEqual(await panel.locator('time').allTextContents(), ['09:00', '18:00']);
  const decline = first.getByRole('button', { name: 'Не смогу' });
  await decline.click();
  await first.getByRole('alert').waitFor();
  await decline.click();
  await first.getByText('Вы отказались').waitFor();
  await first.getByRole('button', { name: 'Отменить отказ' }).click();
  await decline.waitFor();
  assert.equal(attempts, 3);
  await first.getByRole('link').click();
  await page.waitForURL('**/guilds/8/calendar');
  await panel.waitFor({ state: 'hidden' });
});

test('mobile notifications expand on tap, page through long lists and confirm deletion', async t => {
  const page = await sitePage(t, { width: 320, member: true, hasTouch: true });
  await page.setViewportSize({ width: 320, height: 580 });
  const items = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, message: 'Оповещение ' + (i + 1) + '. ' + 'Подробности встречи. '.repeat(8),
    created_at: new Date().toISOString(), read_at: null, game, guild, link: '/posts/7',
  }));
  const removed = [];
  let reads = 0;
  await page.route(notificationsUrl, route => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    return route.fulfill({ json: {
      data: current === 1 ? items.slice(0, 10) : items.slice(10),
      current_page: current, last_page: 2, unread_count: items.filter(item => !item.read_at).length,
    } });
  });
  await page.route('**/api/v1/notifications/1/read', route => {
    reads++;
    items[0].read_at = new Date().toISOString();
    return route.fulfill({ json: { data: items[0] } });
  });
  await page.route('**/api/v1/notifications', route => {
    const ids = route.request().postDataJSON().ids;
    removed.push(...ids);
    return route.fulfill({ json: { data: { deleted_ids: ids } } });
  });
  await page.goto(origin);
  const panel = await openPanel(page, 'Оповещения');
  const first = panel.getByRole('listitem').first();
  const message = first.getByRole('button', { name: /Оповещение 1\./ });
  await message.tap();
  await first.getByText('Новое').waitFor({ state: 'hidden' });
  assert.equal(await message.getAttribute('aria-expanded'), 'true');
  assert.equal(reads, 1);
  const close = panel.getByRole('button', { name: 'Закрыть' });
  const top = (await close.boundingBox()).y;
  await first.getByRole('button', { name: 'Удалить оповещение' }).tap();
  const confirm = page.getByRole('dialog', { name: 'Удалить оповещение?' });
  await confirm.getByRole('button', { name: 'Отмена' }).tap();
  await confirm.waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: 'Выбрать оповещения' }).tap();
  await first.getByRole('checkbox').check();
  const bulk = panel.getByRole('button', { name: 'Удалить выбранные' });
  const footerTop = (await bulk.boundingBox()).y;
  await panel.getByRole('checkbox', { name: 'Выбрать оповещение 10', exact: true }).scrollIntoViewIfNeeded();
  const last = panel.getByRole('checkbox', { name: 'Выбрать оповещение 12', exact: true });
  await last.check();
  assert.equal((await close.boundingBox()).y, top);
  assert.equal((await bulk.boundingBox()).y, footerTop);
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
  await bulk.tap();
  const bulkDialog = page.getByRole('dialog', { name: 'Удалить выбранные оповещения (2)?' });
  assert.deepEqual(removed, []);
  await bulkDialog.getByRole('button', { name: 'Удалить', exact: true }).tap();
  await last.waitFor({ state: 'detached' });
  assert.deepEqual(removed, [1, 12]);
  await panel.getByRole('button', { name: 'Отмена' }).tap();
  await panel.getByRole('link', { name: 'Перейти к посту' }).first().tap();
  await page.waitForURL('**/posts/7');
  await panel.waitFor({ state: 'hidden' });
});

test('deleting one unread notification keeps the count from pages that have not loaded', async t => {
  const page = await sitePage(t, { member: true, width: 390, hasTouch: true });
  const item = { id: 8, created_at: new Date().toISOString(), message: 'Итоги сбора', read_at: null };
  let deletes = 0;
  await page.route(notificationsUrl, route => route.fulfill({ json: {
    data: deletes ? [{ ...item, id: 9, message: 'Следующий сбор' }] : [item],
    per_page: 1, unread_count: 6 - deletes, current_page: 1, last_page: 6 - deletes,
  } }));
  await page.route('**/api/v1/notifications/8', route => {
    assert.equal(route.request().method(), 'DELETE');
    deletes++;
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin);
  const panel = await openPanel(page, 'Оповещения');
  await panel.getByText('Непрочитанные · 6').waitFor();
  await panel.getByRole('button', { name: 'Удалить оповещение' }).tap();
  const confirm = page.getByRole('dialog', { name: 'Удалить оповещение?' });
  assert.equal(deletes, 0);
  await confirm.getByRole('button', { name: 'Удалить', exact: true }).tap();
  await panel.getByText('Непрочитанные · 5').waitFor();
  await panel.getByText('Следующий сбор').waitFor();
  assert.equal(deletes, 1);
});
