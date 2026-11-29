import assert from 'node:assert/strict';
import test from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const account = {
  id: 9,
  name: 'Луна',
  email: 'luna@example.test',
  theme_preference: 'dark',
  timezone: 'Europe/Moscow',
  guild_ids: [8],
};
const avatar = {
  name: 'avatar.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iFVUAAAAASUVORK5CYII=', 'base64'),
};

async function setup(t, options = {}, user = account) {
  const page = await sitePage(t, { member: true, ...options });
  await page.route('**/api/v1/user', route => route.fulfill({ json: user }));
  return page;
}

async function readForm(request) {
  return new Response(request.postDataBuffer(), {
    headers: { 'Content-Type': request.headers()['content-type'] },
  }).formData();
}

function shell(page, mobile) {
  const header = page.getByRole('banner');
  const navigation = mobile
    ? page.getByRole('button', { name: 'Открыть меню' })
    : page.getByLabel('Боковое меню', { exact: true });
  return Promise.all([header, navigation].map(locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return [el.clientWidth, style.backgroundColor, style.color, style.borderBottomColor];
  })));
}

for (const [width, theme] of [[1440, 'dark'], [320, 'light']]) {
  test('profile opens from the home menu with the same shell at ' + width + 'px', async t => {
    const mobile = width < 768;
    const user = { ...account, theme_preference: theme, avatar_url: '/assets/images/1.webp' };
    const page = await setup(t, { width }, user);
    await page.goto(origin);
    const menu = page.getByRole('button', { name: 'Меню пользователя' });
    await menu.waitFor();
    const home = await shell(page, mobile);
    await menu.click();
    await page.getByRole('menuitem', { name: 'Профиль', exact: true }).click();
    await page.waitForURL('**/profile');
    const profile = page.getByRole('region', { name: 'Профиль', exact: true });
    const form = profile.getByRole('form', { name: 'Данные профиля' });
    await form.getByText(user.email).waitFor();
    await form.getByRole('img', { name: 'Аватар профиля' }).waitFor();
    assert.equal(await form.getByLabel('Имя', { exact: true }).inputValue(), user.name);
    assert.match(await form.getByLabel('Часовой пояс', { exact: true }).textContent(), /Europe\/Moscow/);
    assert.deepEqual(await shell(page, mobile), home);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    const details = await form.boundingBox();
    const appearance = await profile.getByRole('group', { name: 'Тема оформления' }).boundingBox();
    if (mobile) {
      assert.ok(appearance.y >= details.y + details.height);
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      await page.getByRole('dialog', { name: 'Меню' }).getByRole('link', { name: 'Журнал гильдии' }).waitFor();
    } else {
      assert.ok(appearance.x >= details.x + details.width);
    }
  });
}

test('theme saves independently and the submitted profile keeps the draft name, timezone and avatar', async t => {
  const page = await setup(t);
  let user = { ...account };
  const writes = [];
  await page.route('**/api/v1/user', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: user });
    const form = await readForm(route.request());
    writes.push(form);
    if (form.has('theme_preference')) {
      user = { ...user, theme_preference: form.get('theme_preference') };
    } else {
      user = { ...user, name: form.get('name'), timezone: form.get('timezone'), avatar_url: '/assets/images/2.webp' };
    }
    return route.fulfill({ json: { user } });
  });
  await page.goto(origin + '/profile');
  const form = page.getByRole('form', { name: 'Данные профиля' });
  const submit = form.getByRole('button', { name: 'Сохранить профиль' });
  assert.ok(await submit.isDisabled());
  await form.getByLabel('Имя', { exact: true }).fill('  Полярная звезда  ');
  await form.getByLabel('Часовой пояс', { exact: true }).click();
  const picker = page.getByRole('dialog');
  await picker.getByPlaceholder('Поиск...').fill('Europe/Samara');
  await picker.getByRole('button', { name: /Europe\/Samara/ }).click();
  await form.locator('input[type=file]').setInputFiles(avatar);
  await form.locator('img[src^="blob:"]').waitFor();
  const themes = page.getByRole('group', { name: 'Тема оформления' });
  await themes.getByRole('button', { name: 'Светлая' }).click();
  await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
  await form.getByRole('button', { name: 'Сохранить профиль' }).click();
  await form.getByRole('status').getByText('Профиль сохранён.').waitFor();
  assert.deepEqual([...writes[0].keys()], ['theme_preference']);
  assert.equal(writes[1].get('name'), 'Полярная звезда');
  assert.equal(writes[1].get('timezone'), 'Europe/Samara');
  assert.equal(writes[1].get('avatar').name, avatar.name);
  assert.equal(writes[1].has('theme_preference'), false);
  await form.getByRole('heading', { name: 'Полярная звезда' }).waitFor();
  await form.locator('img[src="/assets/images/2.webp"]').waitFor();
  assert.ok(await submit.isDisabled());
  await page.reload();
  assert.equal(await form.getByLabel('Имя', { exact: true }).inputValue(), 'Полярная звезда');
  assert.equal(await themes.getByRole('button', { name: 'Светлая' }).getAttribute('aria-pressed'), 'true');
});

test('invalid avatars, theme rollback and server validation leave the profile editable', async t => {
  const page = await setup(t, { width: 390 });
  let writes = 0;
  await page.route('**/api/v1/user', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const form = await readForm(route.request());
    writes++;
    if (form.has('theme_preference')) {
      return route.fulfill({ status: 503, json: { message: 'Тема не сохранена.' } });
    }
    if (form.get('name') === 'Занято') {
      return route.fulfill({ status: 422, json: { message: 'Ошибка', errors: { name: ['Имя занято.'] } } });
    }
    assert.equal(form.get('name'), '');
    assert.equal(form.has('avatar'), false);
    return route.fulfill({ json: { user: { ...account, name: '' } } });
  });
  await page.goto(origin + '/profile');
  const form = page.getByRole('form', { name: 'Данные профиля' });
  const input = form.locator('input[type=file]');
  await input.setInputFiles({ name: 'file.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
  await form.getByRole('alert').getByText(/до 5 МБ/).waitFor();
  await input.setInputFiles({ ...avatar, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  assert.ok(await form.getByRole('button', { name: 'Сохранить профиль' }).isDisabled());
  await input.setInputFiles(avatar);
  await form.getByRole('button', { name: 'Отменить выбор' }).click();
  await form.locator('img[src^="blob:"]').waitFor({ state: 'hidden' });
  assert.equal(writes, 0);
  await form.getByLabel('Имя', { exact: true }).fill('Занято');
  const themes = page.getByRole('group', { name: 'Тема оформления' });
  await themes.getByRole('button', { name: 'Системная' }).click();
  await themes.getByRole('alert').getByText('Тема не сохранена.').waitFor();
  assert.equal(await themes.getByRole('button', { name: 'Тёмная' }).getAttribute('aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')));
  assert.equal(await form.getByRole('alert').count(), 0);
  await form.getByRole('button', { name: 'Сохранить профиль' }).click();
  await form.getByRole('alert').getByText('Имя занято.').waitFor();
  await form.getByLabel('Имя', { exact: true }).fill('');
  await form.getByRole('button', { name: 'Сохранить профиль' }).click();
  await form.getByRole('status').waitFor();
  await form.getByText(account.email).waitFor();
});

test('password dialog validates, retries, clears secrets and preserves the profile draft', async t => {
  const page = await setup(t, { width: 320 });
  const writes = [];
  await page.route('**/api/v1/user/password', route => {
    assert.equal(route.request().method(), 'PUT');
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) {
      return route.fulfill({ status: 422, json: { message: 'Текущий пароль указан неверно.' } });
    }
    return route.fulfill({ json: { message: 'Пароль изменён.' } });
  });
  await page.goto(origin + '/profile');
  const form = page.getByRole('form', { name: 'Данные профиля' });
  await form.getByLabel('Имя', { exact: true }).fill('Черновик');
  const open = page.getByRole('main').getByRole('button', { name: 'Сменить пароль' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Смена пароля' });
  await dialog.getByText('Текущий пароль', { exact: true }).click();
  assert.ok(await dialog.getByLabel('Текущий пароль', { exact: true }).evaluate(input => input === document.activeElement));
  await dialog.getByLabel('Текущий пароль', { exact: true }).fill('old-example');
  await dialog.getByLabel('Новый пароль', { exact: true }).fill('new-example');
  await dialog.getByLabel('Подтверждение нового пароля').fill('mismatch');
  const submit = dialog.getByRole('button', { name: 'Сменить пароль' });
  await submit.click();
  await dialog.getByRole('alert').getByText('Пароли не совпадают.').waitFor();
  assert.equal(writes.length, 0);
  await dialog.getByLabel('Подтверждение нового пароля').fill('new-example');
  await submit.click();
  await dialog.getByRole('alert').getByText('Текущий пароль указан неверно.').waitFor();
  await dialog.getByLabel('Текущий пароль', { exact: true }).fill('correct-example');
  await submit.click();
  await page.getByRole('status').getByText('Пароль успешно изменён.').waitFor();
  assert.deepEqual(writes[1], {
    current_password: 'correct-example',
    password: 'new-example',
    password_confirmation: 'new-example',
  });
  assert.equal(await form.getByLabel('Имя', { exact: true }).inputValue(), 'Черновик');
  await open.click();
  assert.equal(await dialog.getByLabel('Новый пароль', { exact: true }).inputValue(), '');
  assert.equal(await dialog.getByLabel('Текущий пароль', { exact: true }).inputValue(), '');
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(writes.length, 2);
});

test('a guest opening the profile is sent to login with a return URL', async t => {
  const page = await sitePage(t);
  await page.goto(origin + '/profile');
  await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/profile');
  assert.equal(await page.getByRole('form', { name: 'Данные профиля' }).count(), 0);
});
