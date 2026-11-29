import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origin, sitePage } from './game-site.mjs';

const game = {
  id: 4,
  name: 'Throne and Liberty',
  localizations: [
    { id: 3, name: 'Европа', servers: [{ id: 9, name: 'Zenith' }, { id: 10, name: 'Starfall' }] },
    { id: 6, name: 'Корея', servers: [{ id: 12, name: 'Solar' }] },
  ],
  max_classes_per_character: 1,
  game_classes: [{ id: 5, name: 'Mage', name_ru: 'Маг' }, { id: 7, name: 'Ranger', name_ru: 'Лучник' }],
};
const tags = [
  { id: 20, name: 'Рейды', slug: 'raids' },
  { id: 22, name: 'Походы', slug: 'runs', used_by_user_id: 9 },
];
const ownAvatar = '/assets/images/1.webp';
const profileAvatar = '/assets/images/2.webp';
const character = {
  id: 1, game_id: 4, name: 'Астра', guild: { id: 8, name: 'Север' }, is_main: true,
  localization_id: 3, localization: game.localizations[0], server_id: 9, server: game.localizations[0].servers[0],
  game_classes: [game.game_classes[0]], tags: [tags[0]], use_profile_avatar: true,
  avatar: 'characters/1/avatar/image', own_avatar_url: ownAvatar, avatar_url: profileAvatar,
};
const upload = {
  name: 'portrait.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aUioAAAAASUVORK5CYII=', 'base64'),
};

async function editorPage(t, { width = 1400, profile = character, theme = 'dark' } = {}) {
  const page = await sitePage(t, { width, member: true });
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: 9, name: 'Участник', email: 'member@example.test', guild_ids: [8], avatar_url: profileAvatar, theme_preference: theme,
  } }));
  await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: game } }));
  await page.route('**/api/v1/characters/1', route => route.fulfill({ json: { data: profile } }));
  await page.route('**/api/v1/tags', route => route.fulfill({ json: { data: tags } }));
  return page;
}

async function dataFrom(request) {
  return new Response(request.postDataBuffer(), {
    headers: { 'Content-Type': request.headers()['content-type'] },
  }).formData();
}

async function chooseLocation(page, name) {
  await page.getByLabel('Локализация', { exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test('both editor routes use the home shell and fit desktop and mobile', async t => {
  for (const [width, theme] of [[1400, 'dark'], [390, 'light']]) {
    const page = await editorPage(t, { width, theme });
    await page.goto(origin);
    await page.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    const header = page.getByRole('banner');
    const sidebar = page.getByLabel('Боковое меню', { exact: true });
    const appearance = el => el.evaluate(node => {
      const style = getComputedStyle(node);
      return [node.clientWidth, style.backgroundColor, style.color, style.borderColor];
    });
    const homeHeader = await appearance(header);
    const homeSidebar = width > 768 ? await appearance(sidebar) : null;
    for (const [path, title] of [['create', 'Новый персонаж'], ['1/edit', 'Редактирование персонажа']]) {
      await page.goto(origin + '/my-characters/' + path);
      const form = page.getByRole('form', { name: title });
      await form.getByLabel('Имя персонажа').waitFor();
      assert.deepEqual(await appearance(header), homeHeader);
      if (homeSidebar) assert.deepEqual(await appearance(sidebar), homeSidebar);
      const details = await form.getByRole('region', { name: 'Данные персонажа' }).boundingBox();
      const avatar = await form.getByRole('region', { name: 'Аватар' }).boundingBox();
      assert.equal(avatar.x > details.x, width > 768);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.getByRole('main').getByRole('link', { name: 'Ваши персонажи' }).getAttribute('href'), '/my-characters');
    }
    if (width < 768) {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      await page.getByRole('dialog', { name: 'Меню' }).getByRole('link', { name: 'Журнал гильдии' }).waitFor();
    }
  }
});

test('create validates required values, resets dependent servers, caps classes and preserves fields on a rejected save', async t => {
  const page = await editorPage(t);
  const bodies = [];
  await page.route('**/api/v1/characters', async route => {
    bodies.push(await dataFrom(route.request()));
    return route.fulfill(bodies.length === 1
      ? { status: 422, json: { message: 'Ошибка', errors: { name: ['Имя занято.'] } } }
      : { status: 201, json: { data: { id: 2 } } });
  });
  await page.goto(origin + '/my-characters/create');
  const form = page.getByRole('form');
  const save = form.getByRole('button', { name: 'Добавить персонажа' });
  const server = form.getByLabel('Сервер', { exact: true });
  assert.ok(await server.isDisabled());
  assert.ok(await save.isDisabled());
  assert.equal(await form.getByLabel('Основной персонаж').count(), 0);
  await form.getByLabel('Имя персонажа').fill('  Лин  ');
  await chooseLocation(page, 'Европа');
  await server.click();
  await page.getByPlaceholder('Поиск сервера').fill('star');
  assert.equal(await page.getByRole('button', { name: 'Zenith', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Starfall', exact: true }).click();
  await chooseLocation(page, 'Корея');
  assert.ok(await save.isDisabled());
  await server.click();
  await page.getByRole('button', { name: 'Solar', exact: true }).click();
  const classes = form.getByRole('group', { name: 'Классы', exact: true });
  await classes.getByRole('button', { name: 'Лучник' }).click();
  assert.ok(await classes.getByRole('button', { name: 'Лучник', pressed: true }).isVisible());
  assert.ok(await classes.getByRole('button', { name: 'Маг' }).isDisabled());

  await form.getByRole('combobox', { name: 'Теги' }).click();
  await page.getByRole('option', { name: 'Рейды' }).click();
  await form.locator('input[type=file]').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  await form.getByRole('alert').getByText(/Выберите JPEG/).waitFor();
  await form.locator('input[type=file]').setInputFiles(upload);
  await form.getByText('portrait.png', { exact: true }).waitFor();
  await save.click();
  await form.getByRole('alert').getByText('Имя занято.').waitFor();
  assert.equal(await form.getByLabel('Имя персонажа').inputValue(), '  Лин  ');
  assert.equal(await save.isEnabled(), true);
  const submitted = bodies[0];
  assert.equal(submitted.get('name'), 'Лин');
  assert.equal(submitted.get('game_id'), '4');
  assert.equal(submitted.get('localization_id'), '6');
  assert.equal(submitted.get('server_id'), '12');
  assert.deepEqual(submitted.getAll('game_class_ids[]'), ['7']);
  assert.deepEqual(submitted.getAll('tag_ids[]'), ['20']);
  assert.equal(submitted.get('avatar').name, 'portrait.png');
  assert.equal(submitted.get('use_profile_avatar'), '0');
  assert.ok(!submitted.has('is_main'));
  await form.getByLabel('Имя персонажа').fill('Линна');
  await save.click();
  await page.waitForURL('**/my-characters');
  assert.equal(bodies[1].get('name'), 'Линна');
});

test('editing retains guild and main locks, previews both avatars and submits staged removal only on save', async t => {
  const page = await editorPage(t, { width: 390 });
  const bodies = [];
  await page.route('**/api/v1/characters/1', async route => {
    if (route.request().method() === 'GET') return route.fallback();
    bodies.push(await dataFrom(route.request()));
    return route.fulfill({ json: { data: character } });
  });
  await page.goto(origin + '/my-characters/1/edit');
  const form = page.getByRole('form');
  const avatar = form.getByRole('region', { name: 'Аватар' });
  const image = avatar.getByRole('img');
  const account = avatar.getByRole('checkbox', { name: 'Использовать аватар профиля' });
  assert.equal(await form.getByLabel('Имя персонажа').inputValue(), 'Астра');
  assert.equal(await form.getByLabel('Локализация').innerText(), 'Европа');
  assert.equal(await form.getByLabel('Сервер', { exact: true }).innerText(), 'Zenith');
  assert.ok(await form.getByLabel('Локализация').isDisabled());
  assert.ok(await form.getByLabel('Сервер', { exact: true }).isDisabled());
  assert.ok(await form.getByRole('button', { name: 'Очистить выбор' }).isDisabled());
  assert.ok(await form.getByLabel('Основной персонаж').isChecked());
  assert.ok(await form.getByLabel('Основной персонаж').isDisabled());
  assert.ok(await account.isChecked());
  await avatar.locator('img[src="' + profileAvatar + '"]').waitFor();
  await account.uncheck();
  await avatar.locator('img[src="' + ownAvatar + '"]').waitFor();
  await avatar.getByRole('button', { name: 'Убрать аватар персонажа' }).click();
  assert.equal(await image.count(), 0);
  await avatar.getByRole('button', { name: 'Вернуть аватар' }).click();
  await image.waitFor();
  await avatar.getByRole('button', { name: 'Убрать аватар персонажа' }).click();
  await form.getByRole('button', { name: 'Убрать тег «Рейды»' }).click();
  assert.equal(bodies.length, 0);
  await form.getByRole('button', { name: 'Сохранить изменения' }).click();
  await page.waitForURL('**/my-characters');
  assert.equal(bodies[0].get('_method'), 'PUT');
  assert.equal(bodies[0].get('remove_avatar'), '1');
  assert.equal(bodies[0].get('use_profile_avatar'), '0');
  assert.equal(bodies[0].get('is_main'), '1');
  assert.equal(bodies[0].get('localization_id'), '3');
  assert.equal(bodies[0].get('server_id'), '9');
  assert.equal(bodies[0].get('character_tags_sync'), '1');
  assert.deepEqual(bodies[0].getAll('tag_ids[]'), []);
});

test('a secondary character can become main and can replace or discard its uploaded portrait', async t => {
  const page = await editorPage(t, { profile: { ...character, is_main: false, guild: null } });
  let submitted;
  await page.route('**/api/v1/characters/1', async route => {
    if (route.request().method() === 'GET') return route.fallback();
    submitted = await dataFrom(route.request());
    return route.fulfill({ json: { data: character } });
  });
  await page.goto(origin + '/my-characters/1/edit');
  const form = page.getByRole('form');
  const avatar = form.getByRole('region', { name: 'Аватар' });
  assert.ok(await form.getByLabel('Сервер', { exact: true }).isEnabled());
  await form.getByLabel('Основной персонаж').check();
  await avatar.locator('input[type=file]').setInputFiles(upload);
  await avatar.getByRole('button', { name: 'Отменить загрузку' }).click();
  await avatar.locator('img[src="' + ownAvatar + '"]').waitFor();
  await avatar.locator('input[type=file]').setInputFiles(upload);
  assert.equal(await avatar.getByRole('checkbox').isChecked(), false);
  await form.getByRole('button', { name: 'Сохранить изменения' }).click();
  await page.waitForURL('**/my-characters');
  assert.equal(submitted.get('is_main'), '1');
  assert.equal(submitted.get('avatar').name, 'portrait.png');
  assert.ok(!submitted.has('remove_avatar'));
});

test('all selected classes are visible on opening either form and can be changed at the game limit', async t => {
  const bard = { id: 8, name: 'Бард', image_thumb: '/assets/images/1.webp' };
  const options = [...game.game_classes, bard];
  for (const [width, path] of [[320, '1/edit'], [1400, 'create']]) {
    const editing = path === '1/edit';
    const page = await editorPage(t, { width, profile: { ...character, game_classes: [options[0], bard] } });
    await page.route('**/api/v1/games/4', route => route.fulfill({ json: { data: {
      ...game, game_classes: options, max_classes_per_character: 2,
    } } }));
    await page.goto(origin + '/my-characters/' + path);
    const group = page.getByRole('group', { name: 'Классы', exact: true });
    const mage = group.getByRole('button', { name: 'Маг', exact: true });
    const bardButton = group.getByRole('button', { name: 'Бард', exact: true });
    const ranger = group.getByRole('button', { name: 'Лучник', exact: true });
    await bardButton.waitFor();
    if (!editing) {
      await mage.click();
      await bardButton.click();
    }
    assert.deepEqual(await group.getByRole('button', { pressed: true }).allTextContents(), ['Маг', 'Бард']);
    assert.equal(await bardButton.locator('img').getAttribute('src'), bard.image_thumb);
    assert.ok(await mage.isVisible());
    assert.ok(await bardButton.isVisible());
    assert.ok(await ranger.isDisabled());
    await group.getByText('Выбрано 2 из 2').waitFor();
    await mage.focus();
    await page.keyboard.press('Space');
    await group.getByText('Выбрано 1 из 2').waitFor();
    await ranger.click();
    assert.deepEqual(await group.getByRole('button', { pressed: true }).allTextContents(), ['Лучник', 'Бард']);
    assert.ok(await mage.isDisabled());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('tag creation, removal from the form and confirmed deletion of a personal tag remain separate', async t => {
  const page = await editorPage(t);
  await page.route('**/api/v1/tags', route => route.request().method() === 'GET'
    ? route.fallback()
    : route.fulfill({ status: 201, json: { data: { id: 30, name: 'Арена', used_by_user_id: 9 } } }));
  let deleted = 0;
  await page.route('**/api/v1/tags/30', route => {
    deleted++;
    return deleted === 1
      ? route.fulfill({ status: 422, json: { message: 'Удаление временно недоступно.' } })
      : route.fulfill({ status: 204 });
  });
  await page.goto(origin + '/my-characters/create');
  const input = page.getByRole('combobox', { name: 'Теги' });
  await input.click();
  await input.fill('Арена');
  await page.getByRole('option', { name: /Создать.*Арена/ }).click();
  const remove = page.getByRole('button', { name: 'Убрать тег «Арена»' });
  await remove.click();
  assert.equal(deleted, 0);
  const dialog = page.getByRole('dialog', { name: 'Удалить тег «Арена»?' });
  async function openDeletion() {
    await input.click();
    await input.fill('Арена');
    await page.getByRole('button', { name: 'Удалить тег', exact: true }).click();
    await dialog.waitFor();
  }
  await openDeletion();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(deleted, 0);
  await openDeletion();
  await dialog.getByRole('button', { name: 'Удалить тег', exact: true }).click();
  await dialog.getByRole('alert').getByText('Удаление временно недоступно.').waitFor();
  await dialog.getByRole('button', { name: 'Удалить тег', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(deleted, 2);
  await input.click();
  await input.fill('Рейды');
  await page.getByRole('option', { name: 'Рейды', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Удалить тег', exact: true }).count(), 0);
});

test('editor handles missing game, unavailable data, ownership, sign-in and cancel', async t => {
  const guest = await sitePage(t);
  for (const path of ['/my-characters/create', '/my-characters/1/edit']) {
    await guest.goto(origin + path);
    await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path);
  }
  const main = await sitePage(t, { member: true, mode: 'main' });
  await main.goto(origin + '/my-characters/create');
  await main.getByText('Выберите игру, чтобы добавить персонажа.').waitFor();
  assert.equal(await main.getByRole('form').count(), 0);

  const page = await editorPage(t);
  let attempts = 0;
  await page.route('**/api/v1/games/4', route => {
    attempts++;
    return attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: { data: game } });
  });
  await page.goto(origin + '/my-characters/create');
  await page.getByRole('alert').getByText('Не удалось загрузить форму персонажа.').waitFor();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('form').getByRole('link', { name: 'Отмена' }).click();
  await page.waitForURL('**/my-characters');
  await page.route('**/api/v1/characters/404', route => route.fulfill({ status: 404, json: {} }));
  await page.goto(origin + '/my-characters/404/edit');
  await page.waitForURL('**/my-characters');
});
