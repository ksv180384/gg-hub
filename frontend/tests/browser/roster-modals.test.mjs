import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { chromium } from 'playwright';
import ExcelJS from 'exceljs/dist/exceljs.min.js';

let browser;
let server;
let origin;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  if (process.env.BROWSER_TEST_ORIGIN) {
    origin = process.env.BROWSER_TEST_ORIGIN;
    return;
  }
  const { preview } = await import('vite');
  server = await preview({
    build: { outDir: 'dist/client' },
    preview: { host: '127.0.0.1', port: 0, open: false },
    logLevel: 'error',
  });
  origin = 'http://127.0.0.1:' + server.httpServer.address().port;
});

after(async () => {
  await browser?.close();
  if (server?.httpServer.listening) {
    const closed = once(server.httpServer, 'close');
    server.httpServer.close();
    await closed;
  }
});

async function roster(t, width = 1280, canManage = true) {
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    reducedMotion: 'reduce',
  });
  t.after(() => context.close());
  await context.addCookies([{ name: 'gg-cookie-choice-v1', value: 'necessary', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const responses = {
      '/context': { mode: 'main' },
      '/notifications': {
        data: [{ id: 4, message: 'Тестовое оповещение', read_at: null }],
        current_page: 1,
        last_page: 1,
        unread_count: 1,
      },
      '/user': { id: 2, name: 'Офицер', email: 'officer@example.test' },
      '/guilds/1': { id: 1, name: 'Гильдия', game_id: 1 },
      '/guilds/1/roster': { data: [], meta: { my_permission_slugs: canManage ? ['manage-shadow-members'] : [] } },
      '/games/1': { data: { id: 1, max_classes_per_character: 1 } },
      '/games/1/game-classes': { data: [{ id: 7, name: 'Маг' }] },
    };
    await route.fulfill({ json: responses[path] ?? { data: [] } });
  });
  await page.goto(origin + '/guilds/1/roster');
  await page.getByRole('heading', { name: 'Состав гильдии' }).waitFor();
  await page.getByText('В гильдии пока никого нет.').waitFor();
  return page;
}

test('desktop editor is centered, validates the nickname, keeps focus inside and restores its trigger', async (t) => {
  const page = await roster(t);
  const trigger = page.getByRole('button', { name: 'Добавить персонажа' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Добавить персонажа' });
  const box = await dialog.boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 640) < 2);
  assert.ok(Math.abs(box.y + box.height / 2 - 400) < 2);
  assert.ok(await dialog.getByText(/Теневой персонаж/).isVisible());
  assert.equal(await dialog.getByRole('button', { name: 'Добавить в состав' }).isEnabled(), false);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
  }
  await dialog.getByLabel('Ник персонажа').fill('Лиса');
  await dialog.getByLabel('Классы', { exact: true }).click();
  await page.getByText('Маг', { exact: true }).click();
  await page.keyboard.press('Escape');
  await dialog.waitFor();

  let pending;
  await page.route('**/shadow-members', async route => {
    pending = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { data: {} } });
  });
  await dialog.getByRole('button', { name: 'Добавить в состав' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(pending.name, 'Лиса');
  assert.deepEqual(pending.game_class_ids, [7]);
  await trigger.focus();
  await trigger.press('Enter');
  await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Ник персонажа').inputValue(), '');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.textContent.includes('Добавить персонажа'));
});

test('mobile sheet stays against the bottom and only a downward swipe on the handle dismisses it', async (t) => {
  const page = await roster(t, 390);
  await page.getByRole('button', { name: 'Добавить персонажа' }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить персонажа' });
  const box = await dialog.boundingBox();
  assert.ok(Math.abs(box.y + box.height - 800) < 2);
  assert.equal(box.width, 390);
  assert.ok(await dialog.evaluate(el => document.activeElement === el));
  const grip = await dialog.locator('.modal-handle').boundingBox();
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  for (const distance of [12, 64]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + distance);
    await page.mouse.up();
    if (distance === 12) assert.ok(await dialog.isVisible());
  }
  await dialog.waitFor({ state: 'hidden' });
});

test('a short phone viewport can scroll the form and the trigger identifies its open sheet', async (t) => {
  const page = await roster(t, 390);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 400 });
  const trigger = page.getByRole('button', { name: 'Добавить персонажа' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Добавить персонажа' });
  await dialog.waitFor();
  const controls = await page.locator('button').filter({ hasText: 'Добавить персонажа' }).getAttribute('aria-controls');
  assert.equal(controls, await dialog.getAttribute('id'));
  assert.ok(await dialog.evaluate(el => el.scrollHeight > el.clientHeight));
  await dialog.getByLabel('Ник персонажа').fill('Игрок');
  const submit = dialog.getByRole('button', { name: 'Добавить в состав' });
  await submit.scrollIntoViewIfNeeded();
  const bounds = await submit.boundingBox();
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 400);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
});

test('file picker and drop share validation, preview and explicit import confirmation', async (t) => {
  const page = await roster(t, 390);
  const requests = [];
  let releaseApply;
  const canFinish = new Promise(resolve => { releaseApply = resolve; });
  await page.route('**/roster-import/*', async (route) => {
    const data = route.request().postDataJSON();
    requests.push(data);
    if (route.request().url().endsWith('/apply')) {
      await canFinish;
      await route.fulfill({ json: { created: 1, updated: 0, skipped: 0 } });
      return;
    }
    await route.fulfill({ json: {
      operation_id: 'import-1', revision: 'revision-1', can_edit_owned_tags: false,
      rows: data.rows.map(row => ({
        line: row.line, values: { name: row.name }, status: 'new', has_id: false, candidates: [],
      })),
    } });
  });
  await page.getByRole('button', { name: 'Импорт из Excel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Импорт из Excel' });
  const input = dialog.getByLabel('Выбрать файл Excel');
  const drop = dialog.locator('label').filter({ has: page.locator('input[type=file]') });
  await input.setInputFiles({ name: 'wrong.txt', mimeType: 'text/plain', buffer: Buffer.from('bad') });
  await dialog.getByRole('alert').filter({ hasText: /формате .xlsx/ }).waitFor();
  assert.equal(requests.length, 0);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Состав');
  sheet.addRow(['Ник']);
  sheet.addRow(['Лиса']);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  await input.setInputFiles({ name: 'из-файла.xlsx', mimeType: 'application/octet-stream', buffer: bytes });
  await dialog.getByText('Лиса', { exact: true }).waitFor();
  const transfer = await page.evaluateHandle((array) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(array)], 'перенесённый.xlsx'));
    return data;
  }, [...bytes]);
  await drop.dispatchEvent('drop', { dataTransfer: transfer });
  await dialog.getByText('перенесённый.xlsx').waitFor();
  const decision = dialog.getByRole('combobox', { name: 'Действие для строки 2' });
  await decision.click();
  await page.getByRole('option', { name: 'Пропустить' }).click();
  assert.equal((await decision.innerText()).trim(), 'Пропустить');
  await decision.click();
  await page.getByRole('option', { name: 'Добавить отдельного участника' }).click();
  const apply = dialog.getByRole('button', { name: 'Применить импорт' });
  await apply.waitFor();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].rows, requests[1].rows);
  const submitted = page.waitForRequest('**/roster-import/apply');
  await apply.click();
  await submitted;
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible());
  releaseApply();
  await dialog.getByText(/Добавлено 1, обновлено 0, пропущено 0/).waitFor();
  assert.deepEqual(requests[2].choices, [{ line: 2, action: 'create' }]);
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await dialog.waitFor({ state: 'hidden' });
});

test('read-only roster does not offer editor or import', async (t) => {
  const page = await roster(t, 390, false);
  assert.equal(await page.getByRole('button', { name: 'Добавить персонажа' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Импорт из Excel' }).count(), 0);
});

test('a desktop right drawer keeps its confirmation centered and switches to a bottom sheet on mobile', async (t) => {
  const page = await roster(t);
  await page.getByRole('button', { name: 'Оповещения', exact: true }).click();
  const inbox = page.getByRole('dialog', { name: 'Оповещения' });
  const desktop = await inbox.boundingBox();
  assert.deepEqual(desktop, { x: 1280 - 384, y: 0, width: 384, height: 800 });

  await inbox.getByRole('button', { name: 'Удалить', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Удалить оповещение?' });
  const confirmation = await confirm.boundingBox();
  assert.ok(Math.abs(confirmation.x + confirmation.width / 2 - 640) < 2);
  assert.ok(Math.abs(confirmation.y + confirmation.height / 2 - 400) < 2);
  await page.keyboard.press('Escape');
  await confirm.waitFor({ state: 'hidden' });
  await inbox.waitFor();
  await page.setViewportSize({ width: 767, height: 660 });
  const mobile = await inbox.boundingBox();
  assert.equal(mobile.x, 0);
  assert.equal(mobile.width, 767);
  assert.ok(mobile.y > 0);
  assert.ok(Math.abs(mobile.y + mobile.height - 660) < 2);
  assert.ok(await inbox.locator('.modal-handle').isVisible());

  await page.setViewportSize({ width: 768, height: 660 });
  const tablet = await inbox.boundingBox();
  assert.deepEqual(tablet, { x: 768 - 384, y: 0, width: 384, height: 660 });
  assert.ok(await inbox.locator('.modal-handle').isHidden());
  await page.keyboard.press('Escape');
  await inbox.waitFor({ state: 'hidden' });
});

test('notifications slide in from the right on desktop and from below on a phone', async (t) => {
  const page = await roster(t);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addStyleTag({
    content: '[role="dialog"][data-state="open"] { animation-duration: 60s !important; }',
  });

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole('button', { name: 'Оповещения', exact: true }).click();
    const inbox = page.getByRole('dialog', { name: 'Оповещения' });
    const motion = await inbox.evaluate(el => {
      const [animation] = el.getAnimations();
      animation.pause();
      animation.currentTime = 0;
      const start = el.getBoundingClientRect();
      animation.finish();
      const end = el.getBoundingClientRect();
      return { dx: start.x - end.x, dy: start.y - end.y, width: end.width, height: end.height };
    });
    if (width === 1280) {
      assert.equal(motion.dx, motion.width);
      assert.equal(motion.dy, 0);
    } else {
      assert.equal(motion.dx, 0);
      assert.equal(motion.dy, motion.height);
    }
    await page.keyboard.press('Escape');
    await inbox.waitFor({ state: 'detached' });
  }
});

test('mobile raid roster selects a member in its sheet and places them in the chosen slot', async (t) => {
  const page = await roster(t, 390);
  const raid = { id: 3, name: 'Тестовый рейд', parent_id: null, children: [], members: [] };
  const guild = { id: 1, name: 'Гильдия', game_id: 1, my_permission_slugs: ['formirovat-reidy'] };
  const members = [{ character_id: 8, name: 'Лиса', is_shadow: true, game_classes: [], tags: [] }];
  await page.route('**/api/v1/guilds/1/settings', route => route.fulfill({ json: guild }));
  await page.route('**/api/v1/guilds/1/roster', route => route.fulfill({ json: { data: members } }));
  await page.route('**/api/v1/guilds/1/raids', route => route.fulfill({ json: { data: [raid] } }));
  await page.route('**/api/v1/guilds/1/raids/3', route => route.fulfill({ json: { data: raid } }));
  await page.route('**/raids/3/composition', route => route.fulfill({ json: { data: raid } }));
  await page.goto(origin + '/guilds/1/raids');
  await page.getByText('Тестовый рейд', { exact: true }).click();
  const grid = page.getByRole('dialog', { name: 'Тестовый рейд' });
  await grid.getByRole('button', { name: 'Состав гильдии' }).click();
  const picker = page.getByRole('dialog', { name: 'Состав гильдии' });
  await picker.getByRole('button', { name: /Лиса/ }).click();
  await grid.waitFor();
  const saved = page.waitForRequest('**/raids/3/composition');
  await grid.getByRole('button', { name: 'Поместить в ячейку 1', exact: true }).click();
  assert.deepEqual((await saved).postDataJSON().members, [{ character_id: 8, slot_index: 0 }]);
});
