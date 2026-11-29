const day = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' });

export function groupPartyDates<T>(entries: T[], timestamp: (entry: T) => string | null) {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const value = timestamp(entry);
    const date = value ? new Date(value) : null;
    const label = date && Number.isFinite(date.getTime()) ? day.format(date) : 'Дата не указана';
    const rows = groups.get(label);
    if (rows) rows.push(entry);
    else groups.set(label, [entry]);
  }
  return groups;
}
