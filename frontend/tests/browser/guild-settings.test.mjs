import assert from 'node:assert/strict';
import { test } from 'node:test';
import { journal, origin } from './game-site.mjs';

const permissions = {
  data: 'redaktirovanie-dannyx-gildii',
  description: 'redaktirovanie-opisanie-gildii',
  charter: 'redaktirovanie-ustav-gildii',
  recruitment: 'redaktirovat-formu-zaiavki-v-giliudiiu',
  tags: 'izmeniat-tegi-gildii',
};

const game = {
  id: 4, name: 'Throne and Liberty',
  localizations: [{ id: 3, name: 'Европа' }, { id: 7, name: 'Азия' }],
};

const logoPath = '/storage/test-guild-logo.png';
const logoPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
  'base64',
);

async function fixture(t, { width = 1440, overrides = {}, firstStatus } = {}) {
  const page = await journal(t, { width, member: true });
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  const appearance = locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return [el.clientWidth, style.backgroundColor, style.color, style.borderBottomColor];
  });
  const sidebar = page.getByLabel('Боковое меню', { exact: true });
  const header = page.getByRole('banner');
  const homeHeader = await appearance(header);
  const homeSidebar = width >= 768 ? await appearance(sidebar) : null;
  const guild = {
    id: 8, name: 'Стражи Севера', game_id: 4, game,
    localization_id: 3, localization: game.localizations[0],
    server_id: 6, server: { id: 6, name: 'Zenith' },
    leader_character_id: 20, leader: { name: 'Астра' }, members_count: 1,
    my_characters: [{ id: 20, name: 'Астра', is_leader: true }],
    is_recruiting: false, tags: [{ id: 9, name: 'PvE' }],
    about_text: '<p>Ходим в рейды</p>', charter_text: 'Правила гильдии',
    can_delete: true, can_change_guild_leader: true, can_change_localization_server: true,
    my_permission_slugs: Object.values(permissions), ...overrides,
  };
  const updates = [];
  await page.route('**' + logoPath, route => route.fulfill({ contentType: 'image/png', body: logoPng }));
  await page.route('**/api/v1/games', route => route.fulfill({ json: { data: [game] } }));
  await page.route('**/api/v1/games/4/localizations/*/servers', route => {
    const europe = route.request().url().includes('/3/servers');
    return route.fulfill({ json: { data: europe ? [guild.server] : [{ id: 11, name: 'Vega' }] } });
  });
  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ json: { data: [
    { character_id: 20, user_id: 9, name: 'Астра' },
    { character_id: 21, user_id: 12, name: 'Руна' },
    { character_id: 22, user_id: null, name: 'Без аккаунта' },
  ] } }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ json: { data: guild } }));
  if (firstStatus) {
    await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ status: firstStatus, json: {} }), { times: 1 });
  }
  await page.route('**/api/v1/tags?guild_id=8', route => route.fulfill({ json: { data: guild.tags } }));
  await page.route('**/api/v1/guilds/8', async route => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fallback();
    const form = await new Response(req.postDataBuffer(), { headers: req.headers() }).formData();
    const body = Object.fromEntries(form);
    updates.push(body);
    if (body.name === 'Занято') {
      return route.fulfill({ status: 422, json: { message: 'Ошибка', errors: { name: ['Название занято'] } } });
    }
    if ('name' in body) guild.name = body.name;
    if ('logo' in body) guild.logo_url = logoPath;
    if (body.remove_logo === '1') guild.logo_url = null;
    if ('charter_text' in body) guild.charter_text = body.charter_text;
    if ('is_recruiting' in body) guild.is_recruiting = body.is_recruiting === '1';
    return route.fulfill({ json: { data: guild } });
  });
  await page.goto(origin + '/guilds/8/settings');
  return { page, updates, guild, header, sidebar, appearance, homeHeader, homeSidebar };
}

test('settings use the home shell and save validated guild data and dependent server choices', async t => {
  const { page, updates, header, sidebar, appearance, homeHeader, homeSidebar } = await fixture(t);
  const form = page.getByRole('form', { name: 'Основные настройки' });
  await form.getByText('Название гильдии').waitFor();
  assert.deepEqual(await appearance(header), homeHeader);
  assert.deepEqual(await appearance(sidebar), homeSidebar);
  assert.equal(await page.getByRole('main').getByRole('link', { name: 'Страница гильдии' }).getAttribute('href'), '/guilds/8/info');
  const name = form.getByLabel('Название гильдии');
  const submit = form.getByRole('button', { name: 'Сохранить настройки' });
  await name.fill('Занято');
  await submit.click();
  await form.getByRole('alert').filter({ hasText: 'Название занято' }).waitFor();
  assert.equal(await name.inputValue(), 'Занято');
  await form.getByLabel('Локализация').click();
  await page.getByRole('option', { name: 'Азия' }).click();
  assert.equal(await form.getByLabel('Сервер', { exact: true }).innerText(), 'Выберите сервер');
  assert.ok(await submit.isDisabled());
  await form.getByLabel('Сервер', { exact: true }).click();
  await page.getByRole('option', { name: 'Vega' }).click();
  await name.fill('Северный дозор');
  await form.getByRole('checkbox').check();
  await submit.click();
  await page.getByRole('heading', { name: 'Северный дозор' }).waitFor();
  await form.getByRole('status').waitFor();
  assert.equal(updates.at(-1).server_id, '11');
  assert.equal(updates.at(-1).localization_id, '7');
  assert.equal(updates.at(-1).dkp_enabled, '1');
  await form.getByLabel('Лидер гильдии').click();
  assert.equal(await page.getByRole('option', { name: 'Без аккаунта' }).count(), 0);
  await page.getByRole('option', { name: 'Руна' }).click();
  await submit.click();
  const dialog = page.getByRole('dialog', { name: 'Сменить лидера гильдии?' });
  await dialog.getByText(/Руна/).waitFor();
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  assert.equal(updates.length, 2);
});

test('delegated editing works on mobile and drafts survive tab switches', async t => {
  const { page, updates, header, appearance, homeHeader } = await fixture(t, {
    width: 375,
    overrides: {
      my_permission_slugs: [permissions.charter, permissions.tags],
      logo_url: logoPath,
      can_delete: false, can_change_guild_leader: false, can_change_localization_server: false,
      my_characters: [{ id: 26, name: 'Маг' }],
    },
  });
  const tabs = page.getByRole('tablist', { name: 'Разделы настроек гильдии' });
  await tabs.waitFor();
  assert.deepEqual(await appearance(header), homeHeader);
  const labels = await tabs.getByRole('tab').allTextContents();
  assert.deepEqual(labels.map(label => label.trim()), ['Основные', 'О гильдии', 'Устав']);
  await page.getByRole('img', { name: 'Логотип гильдии' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /логотип гильдии/i }).count(), 0);
  assert.ok(await page.getByLabel('Название гильдии').isDisabled());
  assert.ok(await page.getByLabel('Сервер', { exact: true }).isDisabled());
  await page.getByRole('button', { name: 'Убрать тег «PvE»' }).click();
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await page.getByText('Настройки сохранены').waitFor();
  assert.deepEqual(updates[0], { tag_ids: '', _method: 'PUT' });
  await tabs.getByRole('tab', { name: 'Устав' }).click();
  await page.getByLabel('Текст устава').fill('Новое правило');
  await tabs.getByRole('tab', { name: 'О гильдии' }).click();
  const about = page.getByRole('tabpanel', { name: 'О гильдии' });
  assert.ok(await about.getByText('Ходим в рейды').isVisible());
  assert.equal(await about.getByRole('button', { name: 'Сохранить' }).count(), 0);
  await tabs.getByRole('tab', { name: 'Устав' }).click();
  await page.getByRole('button', { name: 'Предпросмотр' }).click();
  await page.getByRole('tabpanel').getByText('Новое правило', { exact: true }).waitFor();
  const saved = page.waitForResponse(res => res.url().endsWith('/api/v1/guilds/8'));
  await page.getByRole('tabpanel').getByRole('button', { name: 'Сохранить' }).click();
  await saved;
  assert.deepEqual(updates.at(-1), { charter_text: 'Новое правило', _method: 'PUT' });
  const deleteGuild = page.getByRole('button', { name: 'Удалить гильдию', exact: true });
  assert.ok(await deleteGuild.isVisible());
  assert.ok(await deleteGuild.isDisabled());
  const deleteHintId = await deleteGuild.getAttribute('aria-describedby');
  const deleteHint = page.locator('#' + deleteHintId);
  assert.ok(await deleteHint.isVisible());
  assert.match(await deleteHint.innerText(), /Удалить гильдию может только её лидер/);
  assert.ok(await page.getByRole('button', { name: 'Покинуть гильдию' }).isEnabled());
  await page.getByRole('button', { name: 'Покинуть гильдию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await page.getByRole('dialog', { name: 'Меню' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('a leader sees both conditions on every tab and can leave after transferring leadership', async t => {
  const { page, guild } = await fixture(t, { overrides: {
    members_count: 51,
    can_delete: false,
    my_characters: [{ id: 20, name: 'Астра' }],
  } });
  const leave = page.getByRole('button', { name: 'Покинуть гильдию', exact: true });
  const remove = page.getByRole('button', { name: 'Удалить гильдию', exact: true });
  for (const tab of ['Основные', 'О гильдии']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    for (const [button, condition] of [
      [leave, /передайте лидерство другому участнику/],
      [remove, /в составе останется только ваш персонаж-лидер/],
    ]) {
      assert.ok(await button.isVisible());
      assert.ok(await button.isDisabled());
      const hintId = await button.getAttribute('aria-describedby');
      const hint = page.locator('#' + hintId);
      assert.ok(await hint.isVisible());
      assert.match(await hint.innerText(), condition);
      await button.evaluate(el => el.click());
      assert.equal(await page.getByRole('dialog').count(), 0);
    }
  }
  await page.route('**/api/v1/guilds/8', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const request = route.request();
    const form = await new Response(request.postDataBuffer(), { headers: request.headers() }).formData();
    assert.equal(form.get('leader_character_id'), '21');
    guild.leader_character_id = 21;
    guild.can_change_guild_leader = false;
    guild.my_permission_slugs = [];
    guild.my_characters = [{ id: 20, name: 'Астра', is_leader: false }];
    return route.fulfill({ json: { data: guild } });
  });
  await page.getByRole('tab', { name: 'Основные', exact: true }).click();
  await page.getByLabel('Лидер гильдии').click();
  await page.getByRole('option', { name: 'Руна' }).click();
  assert.ok(await leave.isDisabled());
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  const transfer = page.getByRole('dialog', { name: 'Сменить лидера гильдии?' });
  await transfer.getByRole('button', { name: 'Сменить лидера', exact: true }).click();
  await page.getByText('Выберите своего персонажа и подтвердите его выход из гильдии.').waitFor();
  assert.ok(await leave.isEnabled());
  assert.ok(await remove.isDisabled());
});

test('a leader can leave with another character, then sees deletion enabled as the last member', async t => {
  const leader = { id: 20, name: 'Астра', is_leader: true };
  const alt = { id: 28, name: 'Сокол', is_leader: false };
  const { page, guild } = await fixture(t, { width: 375, overrides: {
    members_count: 2, can_delete: false, my_characters: [leader, alt],
  } });
  const leave = page.getByRole('button', { name: 'Покинуть гильдию', exact: true });
  const remove = page.getByRole('button', { name: 'Удалить гильдию', exact: true });
  await leave.waitFor();
  assert.ok(await leave.isEnabled());
  assert.ok(await remove.isDisabled());
  assert.ok(await page.getByText(/Вы можете вывести другого своего персонажа/).isVisible());
  let leftCharacter;
  await page.route('**/api/v1/guilds/8/leave', route => {
    leftCharacter = route.request().postDataJSON().character_id;
    guild.my_characters = [leader];
    guild.members_count = 1;
    guild.can_delete = true;
    return route.fulfill({ status: 204 });
  });
  await leave.click();
  const leaveDialog = page.getByRole('dialog', { name: 'Покинуть гильдию?' });
  const picker = leaveDialog.getByLabel('Персонаж', { exact: true });
  assert.equal(await picker.innerText(), alt.name);
  await picker.click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), [alt.name]);
  await page.getByRole('option', { name: alt.name }).click();
  await leaveDialog.getByRole('button', { name: 'Покинуть', exact: true }).click();
  await page.getByText(/Вы единственный участник/).waitFor();
  assert.equal(leftCharacter, alt.id);
  assert.ok(await leave.isVisible());
  assert.ok(await leave.isDisabled());
  assert.ok(await remove.isEnabled());
  assert.ok(await page.getByText(/После подтверждения гильдия будет удалена/).isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  let deletes = 0;
  await page.route('**/api/v1/guilds/8', route => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    deletes++;
    return route.fulfill({ status: 204 });
  });
  const deleteDialog = page.getByRole('dialog', { name: 'Удалить гильдию?' });
  await remove.click();
  await deleteDialog.getByRole('button', { name: 'Отмена' }).click();
  await deleteDialog.waitFor({ state: 'hidden' });
  assert.equal(deletes, 0);
  await remove.click();
  await deleteDialog.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/guilds');
  assert.equal(deletes, 1);
});

test('recruitment and Discord settings are reachable after retrying a failed load', async t => {
  const { page, updates } = await fixture(t, { firstStatus: 503, width: 390 });
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByRole('tab', { name: 'Форма заявки' }).click();
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('button', { name: 'Открыть набор в гильдию' }).click();
  await panel.getByText('Набор открыт').waitFor();
  assert.equal(updates.at(-1).is_recruiting, '1');
  await panel.getByRole('button', { name: 'Добавить поле' }).click();
  const dialog = page.getByRole('dialog');
  assert.ok(await dialog.getByRole('button', { name: 'Добавить', exact: true }).isDisabled());
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await page.getByRole('tab', { name: 'Discord' }).click();
  const instructions = panel.getByRole('button', { name: 'Как подключить вебхук?', exact: true });
  await instructions.click();
  await panel.getByRole('heading', { name: 'Как настроить вебхук в Discord' }).waitFor();
  await instructions.click();
  assert.equal(await instructions.getAttribute('aria-expanded'), 'false');
  await panel.getByLabel('URL вебхука Discord').fill('ошибка');
  assert.ok(await panel.getByRole('button', { name: 'Сохранить' }).isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('application field deletion requires confirmation for the selected field and supports retry', async t => {
  for (const width of [1440, 390]) {
    const { page } = await fixture(t, {
      width,
      overrides: {
        my_permission_slugs: [permissions.recruitment],
        application_form_fields: [
          { id: 17, name: 'Ваш класс', type: 'text', required: true },
          { id: 28, name: 'Опыт в рейдах', type: 'textarea', required: false },
        ],
      },
    });
    const attempts = [];
    let finishDeletion;
    const pending = new Promise(resolve => { finishDeletion = resolve; });
    await page.route('**/api/v1/guilds/8/application-form-fields/*', async route => {
      const request = route.request();
      attempts.push([request.method(), new URL(request.url()).pathname]);
      if (attempts.length === 1) {
        return route.fulfill({ status: 503, json: { message: 'Не удалось удалить поле. Попробуйте снова.' } });
      }
      await pending;
      return route.fulfill({ status: 204 });
    });

    await page.getByRole('tab', { name: 'Форма заявки' }).click();
    const panel = page.getByRole('tabpanel', { name: 'Форма заявки' });
    const removeClass = panel.getByRole('button', { name: 'Удалить поле «Ваш класс»' });
    const removeExperience = panel.getByRole('button', { name: 'Удалить поле «Опыт в рейдах»' });
    const dialog = page.getByRole('dialog', { name: 'Удалить поле из заявки?' });
    const cancel = dialog.getByRole('button', { name: 'Отмена' });
    const confirm = dialog.getByRole('button', { name: 'Удалить поле', exact: true });

    await removeClass.click();
    await dialog.getByText('Ваш класс', { exact: true }).waitFor();
    const description = await dialog.evaluate(el =>
      el.getAttribute('aria-describedby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent.trim()).join(' '),
    );
    assert.match(description, /Ваш класс.*исчезнет из формы заявки/);
    await cancel.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await removeClass.isVisible());
    await removeExperience.click();
    await dialog.getByText('Опыт в рейдах', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(attempts, []);

    await removeExperience.click();
    await confirm.click();
    await dialog.getByRole('alert').filter({ hasText: 'Попробуйте снова' }).waitFor();
    const retry = page.waitForRequest(request => request.method() === 'DELETE');
    await confirm.click();
    await retry;
    assert.ok(await cancel.isDisabled());
    assert.ok(await dialog.getByRole('button').last().isDisabled());
    await page.keyboard.press('Escape');
    assert.ok(await dialog.isVisible());
    finishDeletion();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await removeExperience.count(), 0);
    assert.ok(await removeClass.isVisible());
    assert.deepEqual(attempts, Array(2).fill(['DELETE', '/api/v1/guilds/8/application-form-fields/28']));
  }
});

test('guild logo can be uploaded, replaced and removed from its edit menu', async t => {
  const { page, updates } = await fixture(t, { width: 375 });
  const upload = page.getByRole('button', { name: 'Загрузить логотип гильдии' });
  const edit = page.getByRole('button', { name: 'Изменить логотип гильдии' });
  const logo = page.getByRole('img', { name: 'Логотип гильдии' });
  const initials = page.getByRole('main').getByText('СС', { exact: true });
  await initials.waitFor();

  async function chooseImage(trigger, filename) {
    const chooser = page.waitForEvent('filechooser');
    await trigger.click();
    const response = page.waitForResponse(res => res.url().endsWith('/api/v1/guilds/8') && res.request().method() === 'POST');
    await (await chooser).setFiles({ name: filename, mimeType: 'image/png', buffer: logoPng });
    await response;
    assert.equal(updates.at(-1).logo.name, filename);
  }

  await chooseImage(upload, 'first.png');
  await logo.waitFor();
  assert.equal(await logo.evaluate(el => getComputedStyle(el).objectFit), 'contain');
  assert.equal(await page.getByText('Удалить логотип', { exact: true }).count(), 0);
  await edit.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await menu.getByRole('menuitem', { name: 'Удалить логотип' }).waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(updates.length, 1);

  await edit.click();
  await chooseImage(menu.getByRole('menuitem', { name: 'Заменить логотип' }), 'next.png');
  await edit.click();
  await menu.getByRole('menuitem', { name: 'Удалить логотип' }).click();
  await upload.waitFor();
  await initials.waitFor();
  assert.equal(updates.at(-1).remove_logo, '1');
  assert.equal(await logo.count(), 0);
});

test('Discord help is next to the event notification and opens independently of the checkbox', async t => {
  for (const width of [1440, 390]) {
    const { page, updates } = await fixture(t, { width });
    await page.getByRole('tab', { name: 'Discord' }).click();
    const row = page.getByRole('listitem').filter({ hasText: 'Начало гильдейского события' });
    const help = row.getByRole('button', { name: 'Подсказка об уведомлении перед событием' });
    const box = row.getByRole('checkbox');
    const lastLine = await row.locator('label').evaluate(label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = Array.from(range.getClientRects());
      return lines.at(-1).right;
    });
    const icon = await help.boundingBox();
    assert.ok(icon && Math.abs(icon.x - lastLine) < 14);
    await help.click();
    const popover = page.getByRole('dialog', { name: 'Уведомление перед событием' });
    await popover.getByText(/календаре гильдии/).waitFor();
    assert.ok(await box.isDisabled());
    assert.equal(await box.isChecked(), false);
    await page.keyboard.press('Escape');
    await popover.waitFor({ state: 'hidden' });
    assert.equal(updates.length, 0);
  }
});

test('guest and non-member cannot open guild settings', async t => {
  const guest = await journal(t);
  await guest.goto(origin + '/guilds/8/settings');
  await guest.waitForURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/guilds/8/settings');
  const { page } = await fixture(t, { firstStatus: 404 });
  await page.waitForURL(url => url.pathname === '/guilds');
  assert.equal(await page.getByRole('tablist', { name: 'Разделы настроек гильдии' }).count(), 0);
});
