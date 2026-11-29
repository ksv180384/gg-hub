import type { EventRecurrence } from '@/shared/api/eventsApi';

export const recurrenceLabels: Record<EventRecurrence, string> = {
  once: 'Один раз',
  daily: 'Ежедневно',
  weekly: 'Еженедельно',
  monthly: 'Ежемесячно',
  yearly: 'Ежегодно',
};
