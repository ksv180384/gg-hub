import assert from 'node:assert/strict';
import test from 'node:test';
import { registerRouletteSocketHandlers } from '../src/rouletteSocketHandler.js';

async function setup(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 });
    t.mock.method(globalThis, 'fetch', async (_url, request) => {
        const { token } = JSON.parse(request.body);
        return Response.json({ data: { guild_id: 8, user_id: 7, character_ids: [17], can_manage: token === 'host' } });
    });
    const broadcasts = [];
    let onConnection;
    registerRouletteSocketHandlers({
        on(_event, callback) { onConnection = callback; },
        to(room) {
            return { emit(event, data) { broadcasts.push({ event, data, room }); } };
        },
    }, {});

    async function join(token) {
        const handlers = new Map();
        const messages = [];
        const socket = {
            messages,
            data: {},
            join() {},
            leave() {},
            on(event, callback) { handlers.set(event, callback); },
            emit(event, data) { messages.push({ event, data }); },
            send(event, fields = {}) { return handlers.get('roulette:' + event)({ guildId: 8, ...fields }); },
        };
        onConnection(socket);
        await socket.send('join', { token });
        return socket;
    }

    return {
        host: await join('host'),
        join,
        events: event => broadcasts.filter(message => message.event === 'roulette:' + event).map(message => message.data),
    };
}

const entries = [17, 18, 19].map(character_id => ({ kind: 'guild', character_id }));

test('only a manager starts a round; its roster and weights stay fixed through concurrent requests and reconnection', async t => {
    const { host, join, events } = await setup(t);
    const viewer = await join('member');
    const secondHost = await join('host');
    host.send('spin-request');
    host.send('entries:update', { entries });
    viewer.send('spin-request');
    host.send('spin-request', { entries: entries.slice().reverse() });
    assert.equal(events('spin').length, 0);

    // A zero RNG draw must skip the first zero-weight entry.
    t.mock.method(Math, 'random', () => 0);
    host.send('spin-request', { durationMs: 2000, weights: [0, 2, 1], entries });
    const [spin] = events('spin');
    assert.equal(spin.winIdx, 1);
    assert.ok(spin.norm > 0 && spin.norm < 240);
    t.mock.timers.tick(500);
    secondHost.send('spin-request');
    secondHost.send('entries:update', { entries: [] });
    secondHost.send('elimination-mode:set', { enabled: true });
    assert.equal(events('spin').length, 1);
    assert.equal(events('elimination-mode').length, 0);
    const during = (await join('member')).messages.at(-1).data;
    assert.equal(during.spin.elapsedMs, 500);
    assert.deepEqual(during.spin.entries, entries);
    assert.deepEqual(during.spin.weights, [0, 2, 1]);
    t.mock.timers.tick(1500);
    const after = (await join('member')).messages.at(-1).data;
    assert.deepEqual(after.winner, entries[1]);
    assert.equal(after.spin, null);
    assert.equal(after.angle, (630 - spin.norm) % 360);
    assert.deepEqual(after.resultWeights, [0, 2, 1]);
    host.send('entries:update', { entries: entries.slice(1) });
    assert.equal((await join('member')).messages.at(-1).data.winner, null);
});

test('weighted boundaries skip zeroes and all-zero weights fall back to equal chances', async t => {
    const { host, events } = await setup(t);
    host.send('entries:update', { entries });
    const random = t.mock.method(Math, 'random', () => 0.5);
    for (const [draw, weights, index] of [
        [0, [0, 0, 0], 0],
        [0.2499, [1, 0, 3], 0],
        [0.25, [1, 0, 3], 2],
        [0.9999, [1, 3, 0], 1],
    ]) {
        random.mock.mockImplementation(() => draw);
        host.send('spin-request', { entries, weights, durationMs: 500 });
        const spin = events('spin').at(-1);
        assert.equal(spin.winIdx, index);
        assert.equal(spin.duration, 2000);
        const before = spin.weights.slice(0, index).reduce((a, b) => a + b, 0);
        const sum = spin.weights.reduce((a, b) => a + b, 0);
        assert.ok(spin.norm > 360 * before / sum);
        assert.ok(spin.norm < 360 * (before + spin.weights[index]) / sum);
        t.mock.timers.tick(2000);
    }
});

test('one elimination series continues on the server after the initiating socket leaves', async t => {
    const { host, join, events } = await setup(t);
    host.send('entries:update', { entries });
    host.send('elimination-mode:set', { enabled: true });
    host.send('spin-request', { entries, weights: [1, 3, 5], durationMs: 2000 });
    host.send('leave');
    t.mock.timers.tick(2650);
    const [first, second] = events('spin');
    assert.deepEqual(second.entries, first.entries.filter((_, i) => i !== first.winIdx));
    assert.deepEqual(second.weights, first.weights.filter((_, i) => i !== first.winIdx));
    t.mock.timers.tick(2650);
    const state = (await join('member')).messages.at(-1).data;
    assert.equal(events('spin').length, 2);
    assert.deepEqual(state.entries, second.entries.filter((_, i) => i !== second.winIdx));
    assert.deepEqual(state.winner, state.entries[0]);
    assert.deepEqual(state.resultWeights, [1]);
});

test('a manager adding beyond the room limit receives the roster displayed by other viewers', async t => {
    const { host, join, events } = await setup(t);
    const full = Array.from({ length: 400 }, (_, i) => ({ kind: 'guild', character_id: i + 1 }));
    host.send('entries:update', { entries: full });
    host.send('entries:update', { entries: [...full, { kind: 'guild', character_id: 401 }] });
    assert.equal(events('entries').length, 1);
    assert.deepEqual(host.messages.at(-1).data.entries, full);
    assert.deepEqual((await join('member')).messages.at(-1).data.entries, full);
});
