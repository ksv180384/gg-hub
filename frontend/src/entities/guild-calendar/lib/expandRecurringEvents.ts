import type { EventRecurrence, GuildEvent } from '@/shared/api/eventsApi';
import type { CalendarEvent } from '@/shared/ui';

type Series = Pick<GuildEvent, 'id' | 'title' | 'starts_at' | 'ends_at' | 'recurrence' | 'recurrence_ends_at'>;
const dayMs = 24 * 60 * 60 * 1000;

// The API supplies an ISO offset. Advance the series in that offset so viewers see the same instant.
function offsetMilliseconds(iso: string) {
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  if (!offset) return 0;
  const minutes = Number(offset[2]) * 60 + Number(offset[3]);
  return (offset[1] === '-' ? -minutes : minutes) * 60_000;
}

function nextMonth(start: number, months: number, offset: number) {
  const date = new Date(start + offset);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months, 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.getTime() - offset;
}

function expandSeries(event: Series, recurrence: Exclude<EventRecurrence, 'once'>, from: number, to: number) {
  const result: CalendarEvent[] = [];
  let start = Date.parse(event.starts_at);
  const duration = event.ends_at ? Date.parse(event.ends_at) - start : 0;
  const lastStart = Math.min(to, event.recurrence_ends_at ? Date.parse(event.recurrence_ends_at) : to);
  const step = recurrence === 'daily' ? dayMs : recurrence === 'weekly' ? 7 * dayMs : 0;
  const offset = offsetMilliseconds(event.starts_at);
  if (step) start += Math.max(0, Math.ceil((from - duration - start) / step)) * step;

  while (start <= lastStart) {
    if (start + duration >= from) {
      result.push({
        id: event.id,
        title: event.title,
        starts_at: new Date(start).toISOString(),
        ends_at: event.ends_at ? new Date(start + duration).toISOString() : null,
      });
    }
    start = step ? start + step : nextMonth(start, recurrence === 'yearly' ? 12 : 1, offset);
  }
  return result;
}

export function expandRecurringEvents(list: Series[], rangeFrom: Date | null, rangeTo: Date | null): CalendarEvent[] {
  const from = rangeFrom && new Date(rangeFrom).setHours(0, 0, 0, 0);
  const to = rangeTo && new Date(rangeTo).setHours(23, 59, 59, 999);
  return list.flatMap(event => {
    if (from !== null && to !== null) {
      if (event.recurrence && event.recurrence !== 'once') return expandSeries(event, event.recurrence, from, to);
      if (Date.parse(event.starts_at) > to || Date.parse(event.ends_at ?? event.starts_at) < from) return [];
    }
    return [{ id: event.id, title: event.title, starts_at: event.starts_at, ends_at: event.ends_at }];
  });
}
