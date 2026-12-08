import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/events';
const api = '**/api/v1/guilds/8/event-history';
const permissions = ['dobavliat-sobytie', 'redaktirovat-sobytie'];
const existing = {
  id: 3,
  guild_id: 8,
  title: 'Вечерний рейд',
  description: 'Собираемся у ворот',
  occurred_at: '2026-01-31T20:30:45Z',
  dkp: { base_points: 30, distribute_to_participants: true },
  participants: [
    { id: 11, character_id: 10, character: { name: 'Луна' }, dkp: { coefficient: 2, points_override: 16 } },
    { id: 12, character_id: null, external_name: 'Ветер' },
  ],
  screenshots: [{ id: 1, url: '/assets/images/1.webp', title: 'После рейда' }],
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4pAAAAAASUVORK5CYII=', 'base64');

async function setup(t, { width = 1280, rights = permissions, dkp = true, theme = 'dark' } = {}) {
  const page = await sitePage(t, { member: true, width });
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Луна', email: 'user@example.test', guild_ids: [8],
    timezone: 'Asia/Tokyo', theme_preference: theme,
  } }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', dkp_enabled: dkp, my_permission_slugs: rights,
  } } }));
  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ json: { data: [
    { member_id: 1, character_id: 10, name: 'Луна', game_classes: [], dkp_coefficient: 2 },
  ] } }));
  await page.route('**/api/v1/event-history-titles?*', route => route.fulfill({ json: { data: [
    { id: 1, name: 'Штурм', dkp_base_points: 20, distribute_dkp_to_participants: false },
  ] } }));
  await page.route(api + '/3', route => route.fulfill({ json: existing }));
  await page.route(api, route => route.fulfill({ json: { data: [existing] } }));
  return page;
}

const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('creating on a phone preserves all three tabs and submits the selected type, participant and screenshot', async t => {
  const page = await setup(t, { width: 320, theme: 'light' });
  await page.goto(origin + path + '/create');
  await page.getByRole('heading', { name: 'Новое событие' }).waitFor();
  await tab(page, 'Скриншоты').click();
  await page.getByText(/Скриншоты удаляются вместе с отчётом через 3 месяца/).waitFor();
  await page.getByRole('button', { name: 'Создать', exact: true }).click();
  assert.ok(await page.getByRole('alert').getByText('Введите название события.').isVisible());
  assert.equal(await tab(page, 'Информация').getAttribute('aria-selected'), 'true');
  await page.getByText(/прикреплённые скриншоты удаляются через 3 месяца после создания отчёта/).waitFor();
  const title = page.getByRole('combobox', { name: /Название события/ });
  await title.fill('Шт');
  await page.getByRole('option', { name: 'Штурм' }).waitFor();
  await title.press('ArrowDown');
  await title.press('Enter');
  assert.equal(await title.inputValue(), 'Штурм');
  assert.equal(await page.getByText('Введите название события.').count(), 0);
  assert.equal(await page.getByLabel('Очки ДКП за посещение').inputValue(), '20');
  await page.getByLabel('Описание', { exact: true }).fill('Проверка описания');
  assert.ok(await fits(page));
  await tab(page, 'Участники').click();
  await page.getByRole('button', { name: 'Добавить Луна' }).click();
  const nick = page.getByLabel('Ник участника', { exact: true });
  await nick.fill('луна');
  await nick.press('Enter');
  await nick.fill('Гость');
  await nick.press('Enter');
  assert.match(await tab(page, 'Участники').innerText(), /2/);
  assert.ok(await fits(page));
  const coefficient = page.getByLabel('Коэффициент', { exact: true });
  await coefficient.fill('1000');
  await page.getByRole('button', { name: 'Создать', exact: true }).click();
  await page.getByText('Коэффициент ДКП должен быть от 0 до 999.').waitFor();
  await coefficient.fill('1.5');
  await page.getByRole('button', { name: 'Удалить Гость' }).click();

  const paste = () => page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['paste'], 'paste.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, cancelable: true }));
  });
  await paste();
  assert.match(await tab(page, 'Скриншоты').innerText(), /0/);
  await tab(page, 'Скриншоты').click();
  await paste();
  await page.getByRole('button', { name: 'Удалить скриншот 1' }).click();
  const files = page.locator('input[accept="image/*"]');
  await files.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
  await page.getByText('Можно добавлять только изображения.').waitFor();
  await files.setInputFiles({ name: 'raid.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('Подпись', { exact: true }).fill('Сбор');
  await tab(page, 'Информация').click();
  assert.equal(await page.getByLabel('Описание', { exact: true }).inputValue(), 'Проверка описания');
  assert.match(await tab(page, 'Скриншоты').innerText(), /1/);

  const request = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/event-history'));
  await page.getByRole('button', { name: 'Создать', exact: true }).click();
  const body = (await request).postDataBuffer().toString();
  for (const [field, value] of [
    ['title', 'Штурм'], ['description', 'Проверка описания'], ['dkp_base_points', '20'],
    ['participants[0][character_id]', '10'], ['participants[0][dkp_coefficient]', '1.5'],
    ['screenshots[0][title]', 'Сбор'],
  ]) {
    assert.ok(body.includes('name="' + field + '"\r\n\r\n' + value), field);
  }
  assert.ok(body.includes('filename="raid.png"'));
  assert.ok(!body.includes('participants[1]'));
  await page.waitForURL(origin + path);
});

test('viewing, exporting and editing a record preserves its timestamp and distribution and returns to it', async t => {
  const page = await setup(t);
  await page.goto(origin);
  await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
  const shell = () => Promise.all([
    page.getByRole('banner'),
    page.getByLabel('Боковое меню', { exact: true }),
  ].map(locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor])));
  const homeShell = await shell();
  await page.goto(origin + path + '/3');
  await page.getByRole('heading', { name: existing.title }).waitFor();
  assert.deepEqual(await shell(), homeShell);
  assert.match(await page.locator('main time').first().innerText(), /1 февраля 2026.*05:30/);
  await tab(page, 'Участники').click();
  await page.getByText('16 ДКП', { exact: true }).waitFor();
  assert.ok(await page.getByText('Сторонний участник', { exact: true }).isVisible());
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать Excel' }).click();
  assert.match((await download).suggestedFilename(), /\.xlsx$/);
  await tab(page, 'Скриншоты').click();
  await page.getByRole('button', { name: 'После рейда' }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Редактировать', exact: true }).click();
  const title = page.getByRole('combobox', { name: /Название события/ });
  assert.equal(await title.inputValue(), existing.title);
  assert.deepEqual(await shell(), homeShell);
  await title.focus();
  await page.getByRole('option').first().waitFor();
  await page.getByLabel('Описание', { exact: true }).fill('Победа');
  assert.equal(await page.getByLabel('Общее количество ДКП события').inputValue(), '30');
  await tab(page, 'Участники').click();
  assert.equal(await page.getByLabel('Коэффициент', { exact: true }).inputValue(), '2');
  assert.equal(await page.getByLabel('Коррекция', { exact: true }).inputValue(), '16');
  await tab(page, 'Скриншоты').click();
  await page.getByRole('button', { name: 'Удалить скриншот 1' }).click();
  const request = page.waitForRequest(r => r.method() === 'PUT');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  const payload = (await request).postDataJSON();
  assert.equal(payload.occurred_at, existing.occurred_at);
  assert.equal(payload.description, 'Победа');
  assert.equal(payload.distribute_dkp_to_participants, true);
  assert.equal(payload.participants[0].dkp_points_override, 16);
  assert.deepEqual(payload.screenshots, []);
  await page.waitForURL(origin + path + '/3');
});

test('access to adding and editing follows separate permissions, loading can be retried', async t => {
  const page = await setup(t, { rights: ['dobavliat-sobytie'], dkp: false });
  await page.goto(origin + path + '/3/edit');
  await page.getByText('Недостаточно прав для изменения истории событий.').waitFor();
  await page.goto(origin + path + '/3');
  await page.getByRole('heading', { name: existing.title }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Редактировать' }).count(), 0);
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path + '/create');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('combobox', { name: /Название события/ }).waitFor();
  assert.equal(await page.getByLabel('Очки ДКП за посещение').count(), 0);
  const reader = await setup(t, { rights: ['redaktirovat-sobytie'] });
  await reader.goto(origin + path + '/create');
  await reader.getByText('Недостаточно прав для изменения истории событий.').waitFor();
  assert.equal(await reader.getByRole('button', { name: 'Создать', exact: true }).count(), 0);
});

test('the record stays readable when settings fail and Excel import reconciles roster and external names', async t => {
  const page = await setup(t);
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path + '/3');
  await page.getByRole('heading', { name: existing.title }).waitFor();
  await page.getByText('Не удалось загрузить права и настройки гильдии.').waitFor();
  await tab(page, 'Участники').click();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('link', { name: 'Редактировать', exact: true }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать Excel' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const workbook = { name: download.suggestedFilename(), mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.concat(chunks) };

  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(origin + path + '/create');
  await tab(page, 'Участники').click();
  await page.getByText('Не удалось загрузить состав гильдии.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Загрузить из Excel' }).isDisabled());
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('button', { name: 'Добавить Луна' }).waitFor();
  const files = page.locator('input[accept^=".xlsx"]');
  await files.setInputFiles(workbook);
  await page.getByRole('button', { name: 'Удалить Луна' }).waitFor();
  await page.getByRole('button', { name: 'Удалить Ветер' }).waitFor();
  assert.equal(await page.getByText('Сторонний участник', { exact: true }).count(), 1);
  await files.setInputFiles(workbook);
  await page.getByText('Все строки из файла уже есть в списке.').waitFor();
  assert.match(await tab(page, 'Участники').innerText(), /2/);
});

test('an oversized screenshot is rejected and a failed save leaves the draft available for retry', async t => {
  const page = await setup(t);
  await page.goto(origin + path + '/3/edit');
  const description = page.getByLabel('Описание', { exact: true });
  await description.fill('Новый текст');
  await tab(page, 'Скриншоты').click();
  await page.locator('input[accept="image/*"]').setInputFiles({
    name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
  });
  await page.getByText('Размер каждого скриншота должен быть не больше 10 МБ.').waitFor();
  assert.match(await tab(page, 'Скриншоты').innerText(), /1/);
  await page.route(api + '/3', route => route.fulfill({
    status: 422, json: { message: 'Проверьте данные события.' },
  }), { times: 1 });
  const save = page.getByRole('button', { name: 'Сохранить изменения' });
  await save.click();
  await page.getByText('Проверьте данные события.').waitFor();
  await tab(page, 'Информация').click();
  assert.equal(await description.inputValue(), 'Новый текст');
  const nextRequest = page.waitForRequest(r => r.method() === 'PUT');
  await save.click();
  assert.equal((await nextRequest).postDataJSON().description, 'Новый текст');
  await page.waitForURL(origin + path);
});

test('renaming the selected event type in the directory keeps the draft name in sync', async t => {
  const page = await setup(t);
  await page.route('**/api/v1/event-history-titles/1', route => route.fulfill({ json: { data: {
    ...route.request().postDataJSON(), id: 1,
  } } }));
  await page.goto(origin + path + '/create');
  const title = page.getByRole('combobox', { name: /Название события/ });
  await title.focus();
  await page.getByRole('option', { name: 'Штурм' }).click();
  await page.getByLabel('Очки ДКП за посещение').fill('25');
  await page.getByRole('button', { name: 'Виды событий' }).click();
  const dialog = page.getByRole('dialog', { name: 'Виды событий' });
  await dialog.getByRole('button', { name: 'Изменить вид «Штурм»' }).click();
  await dialog.getByLabel('Название вида').fill('Осада');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.getByRole('button', { name: 'Изменить вид «Осада»' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await title.inputValue(), 'Осада');
  assert.equal(await page.getByLabel('Очки ДКП за посещение').inputValue(), '25');
});
