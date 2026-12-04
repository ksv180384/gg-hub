import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

test('checking Telegram never submits the test email address or message', async t => {
  const page = await sitePage(t, { mode: 'admin', member: true });
  await page.route('**/api/v1/user', route => route.fulfill({
    json: { id: 1, name: 'Администратор', email: 'admin@example.test', permissions: ['admnistrirovanie'] },
  }));
  const telegramBodies = [];
  await page.route('**/api/v1/testing/telegram', route => {
    telegramBodies.push(route.request().postData());
    return route.fulfill({ json: { message: 'Telegram проверен.' } });
  });
  let emailBody;
  await page.route('**/api/v1/testing/email', route => {
    emailBody = route.request().postDataJSON();
    return route.fulfill({ json: { message: 'Письмо отправлено.' } });
  });

  await page.goto(origin + '/admin/testing');
  const telegramButton = page.getByRole('button', { name: 'Проверить отправку в Telegram' });
  const emailButton = page.getByRole('button', { name: 'Отправить на email' });
  await telegramButton.waitFor();
  assert.ok(await telegramButton.isEnabled());
  assert.ok(await emailButton.isDisabled());
  const email = 'player@example.test';
  const message = 'PrivateMage /guilds/28/roster/872';
  await page.getByLabel('Email получателя').fill(email);
  await page.getByLabel('Текст письма').fill(message);
  await telegramButton.click();
  await page.getByText('Telegram проверен.', { exact: true }).waitFor();
  assert.deepEqual(telegramBodies, [null]);
  const telegramMessage = 'Осада в 20:00 @игрок';
  await page.getByLabel('Текст для Telegram (необязательно)').fill(telegramMessage);
  const telegramSent = page.waitForResponse('**/api/v1/testing/telegram');
  await telegramButton.click();
  await telegramSent;
  assert.deepEqual(JSON.parse(telegramBodies[1]), { message: telegramMessage });
  await emailButton.click();
  await page.getByText('Письмо отправлено.', { exact: true }).waitFor();
  assert.deepEqual(emailBody, { email, message });
});
