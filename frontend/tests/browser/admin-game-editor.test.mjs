import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const allPermissions = ['admnistrirovanie', 'dobaliat-server', 'obieediniat-servera', 'udaliat-server'];
const server = (id, name) => ({ id, name, slug: name.toLowerCase(), is_active: true, is_merging: false });
const servers = [server(10, 'Aster'), server(11, 'Vega'), server(12, 'Sirius')];
const result = server(13, 'Aurora');
const currentUrl = '**/api/v1/games/4/localizations/2/server-merges/current';
const mergeUrl = '**/api/v1/games/4/localizations/2/servers/merge';
const merge = {
  id: 7,
  target_server_id: 13,
  source_server_ids: [10, 11],
  status: 'pending',
  current_stage: 'characters',
  total_records: 4,
  processed_records: 0,
  progress_percent: 0,
  can_resume: false,
};

async function editor(t, { width = 1280, permissions = allPermissions } = {}) {
  const page = await sitePage(t, { width, mode: 'main', member: true });
  const game = {
    id: 4, name: 'Astral', slug: 'astral', description: 'Описание игры', image: null,
    is_active: true, party_size: 5, max_classes_per_character: 2, game_classes: [],
    localizations: [{ id: 2, code: 'eu', name: 'Европа', is_active: true, servers: [...servers] }],
  };
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Редактор', email: 'editor@example.test', permissions,
  } }));
  await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: game } }));
  await page.route(currentUrl, route => route.fulfill({ json: { data: null } }));
  return { page, game };
}

test('merges two chosen sources into a new server, keeps input on rejection and follows queued progress', async t => {
  const { page, game } = await editor(t);
  const bodies = [];
  await page.route(mergeUrl, route => {
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1) {
      return route.fulfill({ status: 422, json: { message: 'Этот идентификатор уже занят.' } });
    }
    return route.fulfill({ status: 202, json: { data: merge } });
  });
  await page.route('**/api/v1/server-merges/7', route => {
    game.localizations[0].servers = [servers[2], result];
    return route.fulfill({ json: { data: {
      ...merge, status: 'completed', current_stage: null, processed_records: 4, progress_percent: 100,
    } } });
  });
  await page.goto(origin + '/admin/games/4/edit?section=servers');
  await page.getByRole('button', { name: 'Объединить серверы' }).click();
  const launch = page.getByRole('button', { name: 'Запустить объединение' });
  assert.equal(await page.locator('input[type=checkbox]:checked').count(), 0);
  await page.getByLabel('Название сервера').fill('Aurora');
  assert.equal(await page.getByLabel('URL-идентификатор').inputValue(), 'aurora');
  await page.getByRole('checkbox', { name: 'Aster' }).check();
  assert.ok(await launch.isDisabled());
  await page.getByRole('checkbox', { name: 'Vega' }).check();
  await launch.click();
  await page.getByRole('alert').getByText('Этот идентификатор уже занят.').waitFor();
  await page.getByLabel('URL-идентификатор').fill('aurora-eu');
  await launch.click();
  await page.getByText('Объединение в очереди', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Объединить серверы' }).count(), 0);
  await page.getByText('Объединение завершено', { exact: true }).waitFor();
  await page.getByRole('listitem').getByText('Aurora', { exact: true }).waitFor();
  assert.equal(await page.getByRole('listitem').getByText('Vega', { exact: true }).count(), 0);
  assert.ok(await page.getByRole('listitem').getByText('Sirius', { exact: true }).isVisible());
  assert.deepEqual(bodies, ['aurora', 'aurora-eu'].map(slug => ({
    source_server_ids: [10, 11], new_server: { name: 'Aurora', slug },
  })));
});

test('mobile navigation retains the game draft and existing-target mode excludes the destination', async t => {
  const { page, game } = await editor(t, { width: 375, permissions: ['admnistrirovanie', 'obieediniat-servera'] });
  let body;
  await page.route(mergeUrl, route => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { data: { ...merge, status: 'completed', target_server_id: 10 } } });
  });
  await page.goto(origin + '/admin/games/4/edit');
  await page.getByLabel('Название игры').fill('Черновик');
  const nav = page.getByRole('navigation', { name: 'Разделы редактирования' });
  await nav.getByRole('link', { name: /Классы/ }).click();
  await page.getByRole('button', { name: 'Добавить класс' }).waitFor();
  await nav.getByRole('link', { name: /Локализации/ }).click();
  await page.getByLabel('Код', { exact: true }).waitFor();
  await nav.getByRole('link', { name: /Серверы/ }).click();
  assert.equal(await page.getByRole('button', { name: 'Добавить сервер' }).count(), 0);
  await page.getByRole('button', { name: 'Объединить серверы' }).click();
  const target = page.getByLabel('Куда перенести данные');
  await target.click();
  assert.equal(await page.getByRole('option', { name: 'Создать новый сервер' }).count(), 0);
  await page.getByRole('option', { name: 'Vega' }).click();
  await page.getByRole('checkbox', { name: 'Aster' }).check();
  await target.click();
  await page.getByRole('option', { name: 'Aster' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Aster' }).count(), 0);
  const launch = page.getByRole('button', { name: 'Запустить объединение' });
  assert.ok(await launch.isDisabled());
  await page.getByRole('checkbox', { name: 'Vega' }).check();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await launch.click();
  await page.getByText('Объединение завершено', { exact: true }).waitFor();
  assert.deepEqual(body, { source_server_ids: [11], target_server_id: 10 });
  await nav.getByRole('link', { name: 'Основное' }).click();
  assert.equal(await page.getByLabel('Название игры').inputValue(), 'Черновик');

  await page.getByLabel('Максимум классов у персонажа').fill('0');
  await page.getByLabel('Описание', { exact: true }).fill('');
  let saved;
  await page.route('**/api/v1/games/4', async route => {
    const request = route.request();
    saved = await new Response(request.postDataBuffer(), {
      headers: { 'Content-Type': request.headers()['content-type'] },
    }).formData();
    return route.fulfill({ json: { data: game } });
  });
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await page.waitForURL('**/admin/games');
  assert.equal(saved.get('name'), 'Черновик');
  assert.equal(saved.get('description'), '');
  assert.equal(saved.get('max_classes_per_character'), '0');
});

test('reopens a failed merge after reload and resumes it into the same target', async t => {
  const { page, game } = await editor(t);
  await page.route(currentUrl, route => route.fulfill({ json: { data: {
    ...merge, status: 'failed', can_resume: true, error_message: 'Временная ошибка.',
  } } }));
  let resumes = 0;
  await page.route('**/api/v1/server-merges/7/resume', route => {
    resumes++;
    game.localizations[0].servers = [servers[2], result];
    return route.fulfill({ json: { data: { ...merge, status: 'completed', progress_percent: 100 } } });
  });
  await page.goto(origin + '/admin/games/4/edit?section=servers');
  await page.getByText('Временная ошибка.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Объединить серверы' }).count(), 0);
  await page.getByRole('button', { name: 'Продолжить объединение' }).click();
  await page.getByText('Объединение завершено', { exact: true }).waitFor();
  await page.getByRole('listitem').getByText('Aurora', { exact: true }).waitFor();
  assert.equal(resumes, 1);
});

test('recovers from a load error and skips merge status requests without merge permission', async t => {
  const { page } = await editor(t, { permissions: ['admnistrirovanie', 'dobaliat-server'] });
  await page.route('**/api/v1/games/4', route => route.fulfill({
    status: 503, json: { message: 'Игра временно недоступна.' },
  }), { times: 1 });
  let statusReads = 0;
  await page.route(currentUrl, route => {
    statusReads++;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.goto(origin + '/admin/games/4/edit?section=servers');
  await page.getByRole('alert').getByText('Игра временно недоступна.').waitFor();
  await page.getByRole('button', { name: 'Попробовать снова' }).click();
  await page.getByRole('button', { name: 'Добавить сервер' }).click();
  await page.getByLabel('Название сервера').fill('Nova');
  assert.equal(await page.getByRole('button', { name: 'К следующей локализации' }).count(), 0);
  assert.equal(await page.getByLabel('URL-идентификатор').inputValue(), 'nova');
  await page.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(await page.getByRole('button', { name: 'Объединить серверы' }).count(), 0);
  assert.equal(statusReads, 0);
});

test('creates the first localization and server, and only deletes after confirmation', async t => {
  const { page, game } = await editor(t);
  game.localizations = [];
  await page.route('**/api/v1/games/4/localizations', route => {
    const { name, code } = route.request().postDataJSON();
    game.localizations.push({ id: 2, name, code, is_active: true, servers: [] });
    return route.fulfill({ status: 201, json: { data: game.localizations[0] } });
  });
  await page.route('**/api/v1/games/4/localizations/2/servers', route => {
    const created = { ...server(10, 'Нова'), ...route.request().postDataJSON() };
    game.localizations[0].servers.push(created);
    return route.fulfill({ status: 201, json: { data: created } });
  });
  let deletes = 0;
  await page.route('**/api/v1/servers/10', route => {
    deletes++;
    game.localizations[0].servers = [];
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + '/admin/games/4/edit?section=servers');
  await page.getByRole('link', { name: 'Перейти к локализациям' }).click();
  await page.getByLabel('Код', { exact: true }).fill('eu');
  await page.getByLabel('Название', { exact: true }).fill('Европа');
  await page.getByRole('button', { name: 'Добавить локализацию' }).click();
  await page.getByRole('listitem').getByText('Европа').waitFor();
  const nav = page.getByRole('navigation', { name: 'Разделы редактирования' });
  await nav.getByRole('link', { name: /Серверы/ }).click();
  await page.getByRole('button', { name: 'Добавить сервер' }).click();
  await page.getByLabel('Название сервера').fill('Нова');
  await page.getByLabel('URL-идентификатор').fill('nova');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  const remove = page.getByRole('button', { name: 'Удалить сервер Нова' });
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
  assert.equal(deletes, 0);
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByText('В этой локализации пока нет серверов.').waitFor();
  assert.equal(deletes, 1);
});

test('reversing a partially collapsed list keeps the visible header and viewport in place', async t => {
  const { page, game } = await editor(t);
  game.localizations[0].servers = Array.from({ length: 36 }, (_, i) => server(i + 1, 'EU-' + i));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin + '/admin/games/4/edit?section=servers');
  const toggle = page.getByRole('region', { name: 'Европа' }).getByRole('heading').getByRole('button');
  const samples = await toggle.evaluate(async button => {
    const body = document.getElementById(button.getAttribute('aria-controls'));
    const header = button.closest('header');
    const sample = () => ({
      height: body.getBoundingClientRect().height,
      top: header.getBoundingClientRect().top,
      scrollY: window.scrollY,
    });
    const initial = sample();
    button.click();
    const frames = [initial];
    const start = performance.now();
    let reversed = false;
    while (performance.now() - start < 1000) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const frame = sample();
      frames.push(frame);
      if (!reversed && frame.height < initial.height && frame.height > 0) {
        button.click();
        reversed = true;
      } else if (reversed && frame.height === initial.height) {
        break;
      }
    }
    return frames;
  });
  assert.ok(samples.some(frame => frame.height < samples[0].height));
  assert.ok(samples.every(frame => frame.height > 0));
  assert.equal(samples.at(-1).height, samples[0].height);
  assert.ok(samples.every(frame => frame.scrollY === samples[0].scrollY && frame.top === samples[0].top));
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
});

for (const [width, reducedMotion] of [[1280, 'no-preference'], [375, 'no-preference'], [375, 'reduce']]) {
  test(`localization headers collapse and navigate at ${width}px with motion preference ${reducedMotion}`, async t => {
    const { page, game } = await editor(t, { width, permissions: ['admnistrirovanie', 'dobaliat-server'] });
    game.localizations = [
      { id: 8, code: 'eu', name: 'Европа' },
      { id: 2, code: 'kr', name: 'Корея' },
      { id: 5, code: 'jp', name: 'Япония' },
    ].map(loc => ({
      ...loc,
      is_active: true,
      servers: Array.from({ length: 28 }, (_, i) => server(loc.id * 100 + i, loc.code + '-' + i)),
    }));
    await page.emulateMedia({ reducedMotion });
    await page.goto(origin + '/admin/games/4/edit?section=servers');
    const sections = game.localizations.map(loc => page.getByRole('region', { name: loc.name, exact: true }));
    const [first, middle, last] = sections;
    const toggles = sections.map(section => section.getByRole('heading').getByRole('button'));
    const up = 'К предыдущей локализации';
    const down = 'К следующей локализации';

    async function arrived(index) {
      const id = await sections[index].getAttribute('id');
      await page.waitForFunction(id => {
        const section = document.getElementById(id);
        const inset = parseFloat(getComputedStyle(section).scrollMarginTop);
        return Math.abs(section.getBoundingClientRect().top - inset) <= 2;
      }, id);
      assert.ok(await toggles[index].evaluate(button => button === document.activeElement));
    }

    assert.ok(await first.getByRole('button', { name: up }).isDisabled());
    assert.ok(await last.getByRole('button', { name: down }).isDisabled());
    await middle.getByRole('button', { name: 'Добавить сервер' }).click();
    await middle.getByLabel('Название сервера').fill('Черновик');
    await toggles[1].press('Enter');
    assert.equal(await toggles[1].getAttribute('aria-expanded'), 'false');
    await middle.getByLabel('Название сервера').waitFor({ state: 'hidden' });
    assert.equal(await toggles[0].getAttribute('aria-expanded'), 'true');
    assert.equal(await toggles[2].getAttribute('aria-expanded'), 'true');

    await middle.getByRole('button', { name: up }).press('Enter');
    await arrived(0);
    await page.evaluate(() => window.scrollBy({ top: 560, behavior: 'instant' }));
    const headerTop = await first.locator('header').evaluate(header => header.getBoundingClientRect().top);
    const inset = await first.evaluate(section => parseFloat(getComputedStyle(section).scrollMarginTop));
    assert.ok(Math.abs(headerTop - inset) <= 2);
    const frames = await toggles[0].evaluate(async button => {
      const body = document.getElementById(button.getAttribute('aria-controls'));
      const header = button.closest('header');
      const sample = () => ({
        height: body.getBoundingClientRect().height,
        headerTop: header.getBoundingClientRect().top,
        scrollY: window.scrollY,
      });
      const frames = [sample()];
      button.focus({ preventScroll: true });
      button.click();
      const start = performance.now();
      do {
        // Sample the rendered layout after resize observers have run for the frame.
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        frames.push(sample());
      } while (frames.at(-1).height > 0 && performance.now() - start < 1000);
      return frames;
    });
    assert.equal(frames.at(-1).height, 0);
    assert.ok(frames.every(frame => Math.abs(frame.headerTop - inset) <= 2),
      `Expected the sticky header to stay at ${inset}px, got ${frames.map(frame => frame.headerTop)}`);
    const intermediate = frames.filter(frame => frame.height > 0 && frame.height < frames[0].height);
    if (reducedMotion === 'no-preference') {
      assert.ok(intermediate.length > 0, 'The list should shrink over intermediate frames');
      assert.ok(intermediate.some(frame => frame.scrollY < frames[0].scrollY && frame.scrollY > frames.at(-1).scrollY),
        'The viewport should return with the collapsing list');
    } else {
      assert.equal(intermediate.length, 0);
    }
    await arrived(0);
    await first.getByRole('button', { name: down }).click();
    await arrived(1);
    assert.equal(await toggles[1].getAttribute('aria-expanded'), 'false');
    await middle.getByRole('button', { name: down }).click();
    await arrived(2);
    await last.getByRole('button', { name: up }).click();
    await arrived(1);
    await toggles[1].press('Space');
    assert.equal(await middle.getByLabel('Название сервера').inputValue(), 'Черновик');
    assert.equal(await toggles[0].getAttribute('aria-expanded'), 'false');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
}
