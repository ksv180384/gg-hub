import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const email = 'player@example.test';
const password = 'example-password';

async function shellColors(page) {
  return Promise.all(['banner', 'contentinfo'].map(role =>
    page.getByRole(role).evaluate(element => {
      const style = getComputedStyle(element);
      return [style.color, style.backgroundColor];
    }),
  ));
}

for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
  test('guest account navigation keeps the landing shell at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(origin);

    const main = page.getByRole('main');
    const header = page.getByRole('banner');
    const hero = main.getByRole('region', { name: 'Главный экран' });
    await hero.waitFor();
    const colors = await shellColors(page);
    const headingFont = await hero.getByRole('heading', { level: 1 })
      .evaluate(el => getComputedStyle(el).fontFamily);

    await hero.getByRole('link', { name: 'Открыть набор' }).click();
    for (const [heading, link] of [
      ['Создать аккаунт', 'Войти'],
      ['Вход в GG Hub', 'Забыли пароль?'],
      ['Восстановление пароля', 'На главную'],
    ]) {
      const form = main.getByRole('form', { name: heading });
      await form.getByLabel('Email', { exact: true }).waitFor();
      const title = main.getByRole('heading', { level: 1, name: heading });
      assert.equal(await title.evaluate(el => getComputedStyle(el).fontFamily), headingFont);
      assert.deepEqual(await shellColors(page), colors);
      assert.equal(await header.getByRole('link', { name: 'Войти' }).getAttribute('href'), '/login');
      const art = main.locator('.auth-painting');
      await art.evaluate(img => img.decode());
      const scene = await main.locator('.auth-intro').boundingBox();
      const fields = await form.boundingBox();
      if (width < 768) {
        assert.ok(fields.y >= scene.y + scene.height);
      } else {
        assert.ok(fields.x >= scene.x + scene.width);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await main.getByRole('link', { name: link, exact: true }).click();
    }
    await hero.waitFor();
  });
}

for (const width of [1440, 320]) {
  test('login and registration keep the animated fire on the cropped hearth at ' + width + 'px', async t => {
    const page = await sitePage(t, { mode: 'main', width });
    await page.goto(origin + '/login');
    const main = page.getByRole('main');
    for (const heading of ['Вход в GG Hub', 'Создать аккаунт']) {
      const title = main.getByRole('heading', { name: heading, level: 1 });
      await title.waitFor();
      const art = main.locator('.auth-painting');
      const fire = main.locator('canvas.campfire');
      const bed = main.locator('.campfire-embers');
      await art.evaluate(img => img.decode());
      assert.equal(await fire.isVisible(), false);
      assert.equal(await bed.isVisible(), false);

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await fire.waitFor();
      assert.ok(await bed.isVisible());
      assert.match(await bed.getAttribute('src'), /guild-camp-mobile-embers\.webp$/);
      const painting = await art.boundingBox();
      const panel = await main.locator('.auth-art').boundingBox();
      const canvas = await fire.boundingBox();
      const embers = await bed.boundingBox();
      const scale = painting.width / 720;
      assert.ok(Math.abs(painting.height - 540 * scale) < 1);
      assert.ok(Math.abs(canvas.x - (painting.x + 308 * scale)) < 1);
      assert.ok(Math.abs(canvas.y - (painting.y + 173 * scale)) < 1);
      assert.ok(Math.abs(embers.x - (painting.x + 265 * scale)) < 1);
      assert.ok(Math.abs(embers.y - (painting.y + 143 * scale)) < 1);

      const rootX = canvas.x + canvas.width * .49;
      const rootY = canvas.y + canvas.height * .82;
      assert.ok(rootX > panel.x && rootX < panel.x + panel.width);
      assert.ok(rootY > panel.y && rootY < panel.y + panel.height);
      assert.ok(rootY < (await title.boundingBox()).y);
      const emailField = main.getByRole('textbox', { name: 'Email' });
      await emailField.fill(email);
      assert.equal(await emailField.inputValue(), email);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await fire.waitFor({ state: 'hidden' });
      assert.equal(await bed.isVisible(), false);
      if (heading === 'Вход в GG Hub') {
        await main.getByRole('link', { name: 'Создать аккаунт' }).click();
      }
    }
  });
}

test('registration validates confirmation and shows where the verification email was sent', async t => {
  const page = await sitePage(t, { mode: 'main' });
  const requests = [];
  await page.route('**/api/v1/register', route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { requires_email_verification: true } });
  });
  await page.goto(origin + '/register');
  const form = page.getByRole('form', { name: 'Создать аккаунт' });
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Пароль', { exact: true }).fill(password);
  await form.getByLabel('Повторите пароль').fill('mismatch');
  await form.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await form.getByRole('alert').getByText('Пароли не совпадают').waitFor();
  assert.equal(requests.length, 0);
  await form.getByLabel('Повторите пароль').fill(password);
  await form.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await page.getByRole('heading', { name: 'Подтвердите email' }).waitFor();
  await page.getByText('Письмо отправлено на ' + email).waitFor();
  assert.deepEqual(requests, [{ email, password, password_confirmation: password }]);
});

test('the recovery forms accept the email link and return to login', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.goto(origin + '/forgot-password');
  const recovery = page.getByRole('form', { name: 'Восстановление пароля' });
  await recovery.getByLabel('Email').fill(email);
  const request = page.waitForRequest('**/api/v1/forgot-password');
  await recovery.getByRole('button', { name: 'Отправить ссылку' }).click();
  await recovery.getByRole('status').waitFor();
  assert.deepEqual((await request).postDataJSON(), { email });

  await page.goto(origin + '/reset-password?token=sample&email=' + encodeURIComponent(email));
  const reset = page.getByRole('form', { name: 'Новый пароль' });
  assert.equal(await reset.getByLabel('Email').inputValue(), email);
  assert.equal(await page.getByRole('banner').getByRole('link', { name: 'Войти' }).getAttribute('href'), '/login');
  await reset.getByLabel('Новый пароль', { exact: true }).fill(password);
  await reset.getByLabel('Повторите пароль').fill(password);
  const submit = page.waitForRequest('**/api/v1/reset-password');
  await reset.getByRole('button', { name: 'Сохранить пароль' }).click();
  await reset.getByRole('status').getByText('Пароль успешно изменён.').waitFor();
  assert.deepEqual((await submit).postDataJSON(), {
    token: 'sample',
    email,
    password,
    password_confirmation: password,
  });
  await page.getByRole('link', { name: 'Перейти ко входу' }).click();
  await page.getByRole('form', { name: 'Вход в GG Hub' }).waitFor();
});

test('login from the masthead supports password visibility and the remember choice', async t => {
  const page = await sitePage(t, { mode: 'main' });
  await page.route('**/api/v1/login', route => route.fulfill({
    json: { user: { id: 9, name: 'Игрок', email } },
  }));
  await page.goto(origin);
  await page.getByRole('banner').getByRole('link', { name: 'Войти' }).click();
  const form = page.getByRole('form', { name: 'Вход в GG Hub' });
  await form.getByLabel('Email').fill(email);
  const secret = form.getByLabel('Пароль', { exact: true });
  await secret.fill(password);
  await form.getByRole('button', { name: 'Показать пароль' }).click();
  assert.equal(await secret.getAttribute('type'), 'text');
  await form.getByRole('button', { name: 'Скрыть пароль' }).click();
  assert.equal(await secret.getAttribute('type'), 'password');
  await form.getByRole('checkbox', { name: 'Запомнить меня' }).uncheck();
  const request = page.waitForRequest('**/api/v1/login');
  await form.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByRole('button', { name: 'Меню пользователя' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/');
  assert.deepEqual((await request).postDataJSON(), { email, password, remember: false });
});
