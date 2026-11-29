import assert from 'node:assert/strict';
import test from 'node:test';
import { expandRecurringEvents } from '../src/entities/guild-calendar/lib/expandRecurringEvents.ts';

const base = {
  id: 12, title: 'Сбор', starts_at: '2026-01-31T01:00:00+09:00', ends_at: null,
  recurrence: 'monthly', recurrence_ends_at: null,
};

test('monthly and yearly series clamp to the end of a shorter month in the offset of the series', () => {
  const february = expandRecurringEvents([base], new Date(2026, 1, 1), new Date(2026, 1, 28));
  assert.deepEqual(february.map(item => item.starts_at), ['2026-02-27T16:00:00.000Z']);
  const leap = { ...base, starts_at: '2024-02-29T16:00:00Z', recurrence: 'yearly' };
  const year = expandRecurringEvents([leap], new Date(2025, 1, 26), new Date(2025, 2, 1));
  assert.deepEqual(year.map(item => item.starts_at), ['2025-02-28T16:00:00.000Z']);
});

test('a recurring event that starts before the visible range keeps its duration and respects the final instant', () => {
  const series = {
    ...base,
    starts_at: '2026-03-01T20:00:00Z',
    ends_at: '2026-03-03T20:00:00Z',
    recurrence: 'weekly',
    recurrence_ends_at: '2026-03-15T19:59:59Z',
  };
  const events = expandRecurringEvents([series], new Date(2026, 2, 10), new Date(2026, 2, 16));
  assert.deepEqual(events.map(item => [item.starts_at, item.ends_at]), [
    ['2026-03-08T20:00:00.000Z', '2026-03-10T20:00:00.000Z'],
  ]);
});

test('a daily series without an end has the same start instant for viewers across clock changes', () => {
  const series = { ...base, recurrence: 'daily', starts_at: '2026-03-01T09:00:00Z' };
  const range = expandRecurringEvents([series], new Date(2026, 2, 3), new Date(2026, 2, 14));
  const occurrence = range.find(item => item.starts_at.startsWith('2026-03-09'));
  assert.equal(occurrence.starts_at, '2026-03-09T09:00:00.000Z');
  assert.equal(occurrence.ends_at, null);
});
