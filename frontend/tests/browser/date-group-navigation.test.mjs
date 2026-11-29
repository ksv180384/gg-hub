import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const days = [12, 11, 10];
const stamps = days.flatMap(day => Array.from({ length: 14 }, (_, index) =>
  new Date(Date.UTC(2026, 4, day, 14, 30 - index)).toISOString(),
));

const cases = [
  {
    title: 'История гильдии',
    path: '/guilds/8/activity',
    async setup(page) {
      await page.route('**/api/v1/guilds/8/activity*', route => route.fulfill({
        json: {
          data: stamps.map((created_at, index) => ({
            id: index + 1,
            category: 'guild',
            description: 'Запись ' + index,
            created_at,
          })),
          meta: { current_page: 1, per_page: 50, has_more_pages: false },
        },
      }));
    },
  },
  {
    title: 'История ДКП',
    path: '/guilds/8/bank/dkp-history',
    async setup(page) {
      await page.route('**/api/v1/guilds/8/bank/context', route => route.fulfill({
        json: { data: { dkp_enabled: true } },
      }));
      await page.route('**/api/v1/guilds/8/dkp/ledger?*', route => route.fulfill({
        json: {
          data: stamps.map((occurred_at, index) => ({
            id: index + 1,
            source: 'manual',
            amount: 10,
            reason: 'Начисление ' + index,
            occurred_at,
          })),
          meta: { current_page: 1, per_page: 50, last_page: 1, total: stamps.length },
        },
      }));
    },
  },
  {
    title: 'События гильдии',
    path: '/guilds/8/events',
    groupLabels: [/^май 2026/i, /^апрель 2026/i, /^март 2026/i],
    previous: 'К предыдущему месяцу',
    next: 'К следующему месяцу',
    async setup(page) {
      await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({
        json: { data: { id: 8, name: 'Гильдия теста', my_permission_slugs: [] } },
      }));
      await page.route('**/api/v1/guilds/8/event-history', route => route.fulfill({
        json: { data: stamps.map((_, index) => ({
          id: index + 1,
          guild_id: 8,
          title: 'Событие ' + index,
          occurred_at: new Date(Date.UTC(2026, 4 - Math.floor(index / 14), 15 - index % 14, 12)).toISOString(),
          participants: [],
          screenshots: [],
        })) },
      }));
    },
  },
];

async function scrollWithin(section, inset, delta) {
  await section.evaluate((el, { inset, delta }) => {
    window.scrollBy({ top: el.getBoundingClientRect().top - inset + delta, behavior: 'instant' });
  }, { inset, delta });
}

function barBounds(section) {
  return section.getByRole('heading').first().evaluate(heading => {
    const { top, bottom } = heading.parentElement.getBoundingClientRect();
    return { top, bottom };
  });
}

async function waitForArrival(page, target, inset) {
  const label = await target.getAttribute('aria-label');
  await page.waitForFunction(({ label, inset }) => {
    const section = Array.from(document.querySelectorAll('section')).find(
      el => el.getAttribute('aria-label') === label,
    );
    return section && Math.abs(section.getBoundingClientRect().top - inset) <= 1;
  }, { label, inset });
  const hasFocus = await target.getByRole('heading').first().evaluate(el => el === document.activeElement);
  assert.ok(hasFocus);
}

for (const timeline of cases) {
  for (const width of [1440, 375]) {
    test(timeline.title + ' keeps the current date header and navigates between groups at ' + width + 'px', async t => {
      const page = await sitePage(t, { member: true, width });
      await timeline.setup(page);
      await page.goto(origin + timeline.path);
      const feed = page.getByRole('region', { name: timeline.title, exact: true });
      const labels = timeline.groupLabels ?? days.map(day => new RegExp('^' + day + ' мая'));
      const [first, second, third] = labels.map(name => feed.getByRole('region', { name }));
      const previous = timeline.previous ?? 'К предыдущей дате';
      const nextLabel = timeline.next ?? 'К следующей дате';
      await third.getByRole('heading').first().waitFor();
      const inset = await page.getByRole('banner').evaluate(header =>
        getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().height : 0,
      );
      assert.ok(await first.getByRole('button', { name: previous }).isDisabled());
      assert.ok(await third.getByRole('button', { name: nextLabel }).isDisabled());

      await scrollWithin(first, inset, 240);
      assert.ok(Math.abs((await barBounds(first)).top - inset) <= 1);
      await scrollWithin(second, inset, -12);
      assert.ok(Math.abs((await barBounds(first)).bottom - (await barBounds(second)).top) <= 1);
      await scrollWithin(second, inset, 240);
      assert.ok(Math.abs((await barBounds(second)).top - inset) <= 1);

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const next = second.getByRole('button', { name: nextLabel });
      const smooth = await next.evaluate(button => {
        const before = window.scrollY;
        button.click();
        return window.scrollY === before;
      });
      assert.ok(smooth);
      await waitForArrival(page, third, inset);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      const up = third.getByRole('button', { name: previous });
      await up.focus();
      await up.press('Enter');
      await waitForArrival(page, second, inset);
      await second.getByRole('button', { name: previous }).click();
      await waitForArrival(page, first, inset);
    });
  }
}

test('manually scrolling interrupts a date jump', async t => {
  const page = await sitePage(t, { member: true });
  const history = cases[0];
  await history.setup(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin + history.path);
  const first = page.getByRole('region', { name: /^12 мая/ });
  const next = first.getByRole('button', { name: 'К следующей дате' });
  await next.waitFor();
  const stopped = await next.evaluate(async button => {
    button.click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 32 }));
    window.scrollBy({ top: 32, behavior: 'instant' });
    return window.scrollY;
  });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(await page.evaluate(() => window.scrollY), stopped);
});
