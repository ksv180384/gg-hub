import assert from 'node:assert/strict';
import test from 'node:test';
import { registerRouletteSocketHandlers } from '../../../socket_server/src/rouletteSocketHandler.js';
import { origin, sitePage } from './game-site.mjs';

const path = '/guilds/8/roulette';
const roster = [
  { character_id: 11, name: 'Golas', user_id: 9, dkp_coefficient: 0 },
  { character_id: 22, name: 'Луна', user_id: 10, dkp_coefficient: 2 },
  { character_id: 34, name: 'Ветер', user_id: 12, dkp_coefficient: 0 },
];

// Run the actual roulette room handler. Only authentication and the transport are replaced.
function room(t) {
  const clients = new Set();
  const rounds = [];
  let connect;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const token = JSON.parse(options.body).token;
    return Response.json({ data: {
      guild_id: 8, user_id: token === 'manager' ? 9 : 10,
      character_ids: token === 'manager' ? [11] : [22], can_manage: token === 'manager',
    } });
  });
  registerRouletteSocketHandlers({
    on(_name, callback) { connect = callback; },
    to(roomName) {
      return {
        emit(name, payload) {
          if (name === 'roulette:spin') rounds.push(payload);
          for (const client of clients) {
            if (client.room === roomName) client.emit(name, payload);
          }
        },
      };
    },
  }, {});
  async function attach(page) {
    await page.routeWebSocket(url => url.pathname === '/socket.io/', ws => {
      const listeners = new Map();
      const client = {
        data: {},
        on(name, callback) { listeners.set(name, callback); },
        join(name) { this.room = name; },
        leave() { this.room = null; },
        emit(name, payload) { ws.send('42' + JSON.stringify([name, payload])); },
      };
      clients.add(client);
      connect(client);
      ws.send('0' + JSON.stringify({ sid: 'test', upgrades: [], pingInterval: 25000, pingTimeout: 20000 }));
      ws.onMessage(async message => {
        if (typeof message !== 'string') return;
        if (message.startsWith('40')) ws.send('40{"sid":"test"}');
        if (!message.startsWith('42')) return;
        const [name, payload] = JSON.parse(message.slice(2));
        await listeners.get(name)?.(payload);
      });
      ws.onClose(() => clients.delete(client));
    });
  }
  return { attach, rounds };
}

async function viewer(t, channel, { manager = false, width = 1280, theme = 'dark' } = {}) {
  const page = await sitePage(t, { member: true, width });
  await page.route('**/api/v1/user', route => route.fulfill({ json: {
    id: manager ? 9 : 10, guild_ids: [8], name: 'Участник', email: 'viewer@example.test', theme_preference: theme,
  } }));
  await page.route('**/api/v1/guilds/8/settings', route => route.fulfill({ json: { data: {
    id: 8, name: 'Северный ветер', my_permission_slugs: manager ? ['upravlenie-ruletkoi'] : [],
  } } }));
  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ json: { data: roster } }));
  await page.route('**/api/v1/guilds/8/roulette/socket-token', route => route.fulfill({
    json: { data: { token: manager ? 'manager' : 'viewer' } },
  }));
  await channel.attach(page);
  return page;
}
const ready = page => page.getByText('Все участники видят одно колесо', { exact: true }).waitFor();
const count = (page, n) => page.getByRole('heading', { name: 'На колесе · ' + n, exact: true }).waitFor();
const winner = page => page.getByRole('status').filter({ hasText: 'Победитель' });
const settings = page => page.getByRole('dialog', { name: 'Настройки рулетки' });

async function readFace(page, fractions) {
  return page.locator('canvas').evaluate((canvas, samples) => {
    const ctx = canvas.getContext('2d');
    const r = canvas.width / 2;
    return samples.map(fraction => {
      const theta = fraction * 2 * Math.PI;
      return Array.from(ctx.getImageData(r + Math.cos(theta) * r * 0.30, r + Math.sin(theta) * r * 0.30, 1, 1).data);
    });
  }, fractions);
}

test('two viewers share stable sector colors, common settings, and the winner under the pointer after a rejoin', async t => {
  const channel = room(t);
  const manager = await viewer(t, channel, { manager: true, width: 1440 });
  const guest = await viewer(t, channel, { width: 320, theme: 'light' });
  await manager.goto(origin);
  await manager.getByRole('region', { name: 'Публикации сообщества' }).waitFor();
  const shell = () => Promise.all([
    manager.getByRole('banner'), manager.getByLabel('Боковое меню', { exact: true }),
  ].map(locator => locator.evaluate(el => [el.clientWidth, getComputedStyle(el).backgroundColor])));
  const home = await shell();
  await Promise.all([manager.goto(origin + path), guest.goto(origin + path)]);
  await Promise.all([ready(manager), ready(guest)]);
  assert.deepEqual(await shell(), home);
  assert.ok(await manager.getByRole('button', { name: 'Крутить' }).isDisabled());
  assert.equal(await guest.getByRole('button', { name: 'Крутить' }).count(), 0);
  await manager.getByRole('button', { name: 'Добавить всех' }).click();
  await count(guest, 3);
  const before = await readFace(manager, [0.1, 0.48, 0.82]);
  assert.equal(new Set(before.map(color => color.join(','))).size, 3);
  assert.deepEqual(await readFace(guest, [0.1, 0.48, 0.82]), before);
  for (const page of [manager, guest]) {
    const style = await page.getByRole('listitem').filter({ hasText: 'Golas' }).filter({
      has: page.getByText('Golas', { exact: true }),
    }).evaluateAll(rows => {
      const row = rows.find(el => getComputedStyle(el).backgroundImage.includes('linear-gradient'));
      return row && {
        gradient: getComputedStyle(row).backgroundImage,
        sector: getComputedStyle(row).getPropertyValue('--sector-color').trim(),
      };
    });
    assert.ok(style?.gradient.includes('to left') || style?.gradient.includes('270deg'));
    assert.equal(style.sector, '#' + before[0].slice(0, 3).map(c => c.toString(16).padStart(2, '0')).join(''));
  }
  await manager.getByRole('button', { name: 'Убрать с колеса: Луна' }).click();
  await count(guest, 2);
  await guest.reload();
  await ready(guest);
  assert.deepEqual(await readFace(guest, [0.1, 0.62]), [before[0], before[2]]);
  await manager.getByRole('button', { name: 'Открыть набор участников' }).click();
  await guest.getByRole('button', { name: 'Участвовать' }).click();
  await count(manager, 3);
  const listTop = () => guest.getByRole('heading', { name: 'На колесе · 3' }).evaluate(
    el => el.getBoundingClientRect().top + window.scrollY,
  );
  const idleTop = await listTop();
  await manager.getByRole('button', { name: 'Настройки рулетки' }).click();
  await settings(manager).getByLabel('Время вращения, с').fill('2');
  await settings(manager).getByRole('checkbox', { name: /Учитывать коэффициенты/ }).check();
  await settings(manager).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await manager.getByRole('button', { name: 'Крутить' }).click();
  await guest.getByRole('timer').waitFor();
  assert.equal(await listTop(), idleTop);
  await guest.reload();
  await ready(guest);
  for (const page of [manager, guest]) {
    await winner(page).getByText('Луна', { exact: true }).waitFor();
    assert.deepEqual(await readFace(page, [0.12]), [before[1]]);
  }
  assert.equal(await listTop(), idleTop);
  await guest.getByRole('button', { name: 'Скрыть результат' }).click();
  await guest.getByText('Розыгрыш завершён').waitFor();
  assert.equal(await listTop(), idleTop);
  assert.ok(await winner(manager).isVisible());
  assert.equal(channel.rounds.length, 1);
  assert.deepEqual(channel.rounds[0].weights, [0, 0, 2]);
  await guest.reload();
  await winner(guest).getByText('Луна', { exact: true }).waitFor();
  assert.ok(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await guest.getByLabel('Боковое меню', { exact: true }).isVisible(), false);

  await manager.getByRole('button', { name: 'Настройки рулетки' }).click();
  await settings(manager).getByRole('checkbox', { name: /Учитывать коэффициенты/ }).uncheck();
  await settings(manager).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await manager.getByRole('button', { name: 'Крутить' }).click();
  await guest.getByText(/Вращение ·/).waitFor();
  const order = ['Golas', 'Ветер', 'Луна'];
  const expected = channel.rounds.at(-1).winIdx;
  for (const page of [manager, guest]) {
    await winner(page).getByText(order[expected], { exact: true }).waitFor();
    const fraction = await page.locator('canvas').evaluate(canvas => {
      const matrix = new DOMMatrix(getComputedStyle(canvas).transform);
      const rotation = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
      return ((270 - rotation + 360) % 360) / 360;
    });
    assert.equal(Math.floor(fraction * order.length), expected);
    assert.deepEqual(await readFace(page, [fraction]), [[before[0], before[2], before[1]][expected]]);
  }
});

test('elimination finishes after the initiator leaves, including external names, and each survivor keeps their color', async t => {
  const channel = room(t);
  const manager = await viewer(t, channel, { manager: true });
  const observer = await viewer(t, channel);
  await Promise.all([manager.goto(origin + path), observer.goto(origin + path)]);
  await ready(manager);
  const nick = manager.getByLabel('Добавить по нику');
  for (const name of ['Астра', 'Заря', 'Туман']) {
    await nick.fill(name);
    await nick.press('Enter');
  }
  await count(observer, 3);
  const colors = await readFace(observer, [0.1, 0.45, 0.78]);
  await manager.getByRole('button', { name: 'Настройки рулетки' }).click();
  await settings(manager).getByRole('checkbox', { name: /На выбывание/ }).check();
  await settings(manager).getByLabel('Время вращения, с').fill('2');
  await settings(manager).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await manager.getByRole('button', { name: 'Крутить' }).click();
  await observer.getByText(/Вращение ·/).waitFor();
  await manager.close();
  await winner(observer).waitFor();
  assert.equal(channel.rounds.length, 2);
  const remaining = ['Астра', 'Заря', 'Туман'].filter((_, i) => i !== channel.rounds[0].winIdx);
  remaining.splice(channel.rounds[1].winIdx, 1);
  await winner(observer).getByText(remaining[0], { exact: true }).waitFor();
  assert.deepEqual(await readFace(observer, [0.12]), [colors[['Астра', 'Заря', 'Туман'].indexOf(remaining[0])]]);
  await count(observer, 1);
});

test('names on every pastel sector have readable contrast', async t => {
  const channel = room(t);
  const page = await viewer(t, channel, { manager: true });
  const members = Array.from({ length: 17 }, (_, index) => ({
    character_id: index + 1,
    name: 'Игрок ' + (index + 1),
    user_id: index + 1,
    dkp_coefficient: 1,
  }));
  await page.route('**/api/v1/guilds/8/roster', route => route.fulfill({ json: { data: members } }));
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    window.wheelLabelColors = {};
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.getAttribute('aria-label') === 'Колесо розыгрыша') {
        window.wheelLabelColors[text] = this.fillStyle;
      }
      return fillText.call(this, text, ...args);
    };
  });
  await page.goto(origin + path);
  await ready(page);
  await page.getByRole('button', { name: 'Добавить всех' }).click();
  await count(page, members.length);
  const faces = await readFace(page, members.map((_, index) => (index + 0.5) / members.length));
  const inks = await page.evaluate(() => window.wheelLabelColors);

  function luminance(bytes) {
    const [r, g, b] = bytes.map(byte => {
      const channel = byte / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  assert.equal(new Set(faces.map(face => face.join(','))).size, members.length);
  for (const [index, member] of members.entries()) {
    const ink = inks[member.name];
    assert.match(ink, /^#[0-9a-f]{6}$/i);
    const inkLuminance = luminance(ink.slice(1).match(/../g).map(hex => parseInt(hex, 16)));
    const faceLuminance = luminance(faces[index].slice(0, 3));
    assert.ok((faceLuminance + 0.05) / (inkLuminance + 0.05) >= 4.5, member.name);
  }
});
