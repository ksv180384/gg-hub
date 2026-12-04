import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

test('only button presses count, and a failed request still saves the cookie choice', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.context().clearCookies();
  await page.context().addCookies([{ name: 'visitor', value: 'test', url: origin }]);
  const endpoint = '**/api/v1/landing/cookie-clicks';
  const clicks = [];
  await page.route(endpoint, async route => {
    const request = route.request();
    clicks.push({
      body: request.postDataJSON(),
      cookie: await request.headerValue('cookie'),
      referrer: await request.headerValue('referer'),
    });
    await route.fulfill({ status: clicks.length === 1 ? 503 : 204 });
  });

  await page.goto(origin);
  const banner = page.getByRole('complementary', { name: 'Настройки cookies' });
  await banner.waitFor();
  for (const [label, choice] of [
    ['Только необходимые', 'necessary'],
    ['Разрешить все', 'analytics'],
  ]) {
    const recorded = page.waitForResponse(endpoint);
    await banner.getByRole('button', { name: label }).click();
    await recorded;
    await banner.waitFor({ state: 'hidden' });
    const cookies = await page.context().cookies();
    assert.equal(cookies.find(cookie => cookie.name === 'gg-cookie-choice-v1')?.value, choice);
    await page.reload();
    await page.getByRole('contentinfo').getByRole('link', { name: 'Настройки cookies' }).click();
    await banner.waitFor();
  }
  assert.deepEqual(clicks, [
    { body: { choice: 'necessary' }, cookie: null, referrer: null },
    { body: { choice: 'analytics' }, cookie: null, referrer: null },
  ]);
});

test('administrators see both cookie button counts', async t => {
  const page = await sitePage(t, { mode: 'admin', member: true });
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9,
    name: 'Администратор',
    email: 'admin@example.test',
    permissions: ['admnistrirovanie'],
  } }));
  await page.route('**/api/v1/admin/landing-cta-clicks/stats', route => route.fulfill({ json: {
    data: {
      total: 3,
      start_free: 2,
      create_account: 1,
      last_click_at: null,
      cookie_necessary_clicks: 17,
      cookie_allow_all_clicks: 24,
    },
  } }));
  await page.goto(origin + '/admin/landing-cta');
  const section = page.getByRole('region', { name: 'Настройки cookies' });
  await section.waitFor();
  assert.match(await section.innerText(), /Только необходимые\s+17/);
  assert.match(await section.innerText(), /Разрешить все\s+24/);
});
