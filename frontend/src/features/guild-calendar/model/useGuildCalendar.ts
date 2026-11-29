import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { expandRecurringEvents, fromDatetimeLocal, toDatetimeLocal } from '@/entities/guild-calendar';
import { eventsApi, type EventRecurrence, type GuildEvent } from '@/shared/api/eventsApi';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { useGuildEventsSocket } from '@/shared/lib/useGuildEventsSocket';
import type { CalendarEvent } from '@/shared/ui';

function parseRouteCalendarDate(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return null;
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

export function useGuildCalendar() {
  const route = useRoute();
  const guildId = computed(() => Number(route.params.id));
  const guild = ref<Guild | null>(null);
  const permissions = computed(() => guild.value?.my_permission_slugs ?? []);
  const canAddEvent = computed(() => permissions.value.includes('dobavliat-sobytie-kalendar'));
  const canEditEvent = computed(() => permissions.value.includes('redaktirovat-sobytie-kalendar'));
  const canDeleteEvent = computed(() => permissions.value.includes('udaliat-sobytie-kalendar'));
  const selectedDate = ref(parseRouteCalendarDate(route.query.date) ?? new Date());
  const range = ref<{ from: Date; to: Date } | null>(null);
  const events = ref<GuildEvent[]>([]);
  const loading = ref(true);
  const error = ref('');
  const notFound = ref(false);
  let request = 0;

  function loadFailure(cause: unknown) {
    const status = (cause as ApiError)?.status;
    notFound.value = status === 403 || status === 404;
    error.value = 'Не удалось загрузить календарь.';
  }

  async function loadEvents() {
    if (!guild.value || !range.value) return;
    const current = ++request;
    loading.value = true;
    error.value = '';
    try {
      const list = await eventsApi.list(guildId.value, range.value.from, range.value.to);
      if (current === request) events.value = list;
    } catch (cause) {
      if (current === request) {
        events.value = [];
        loadFailure(cause);
      }
    } finally {
      if (current === request) loading.value = false;
    }
  }

  async function loadPage() {
    if (!Number.isSafeInteger(guildId.value) || guildId.value <= 0) {
      notFound.value = true;
      return;
    }
    loading.value = true;
    error.value = '';
    try {
      guild.value = await guildsApi.getGuildForSettings(guildId.value);
      await loadEvents();
    } catch (cause) {
      loadFailure(cause);
      loading.value = false;
    }
  }

  function onViewRange(from: Date, to: Date) {
    range.value = { from, to };
    events.value = [];
    void loadEvents();
  }

  const calendarEvents = computed(() => expandRecurringEvents(events.value, range.value?.from ?? null, range.value?.to ?? null)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id - b.id));
  const eventsById = computed(() => new Map(events.value.map(event => [event.id, event])));
  const eventsForSelectedDay = computed(() => {
    const start = new Date(selectedDate.value);
    start.setHours(0, 0, 0, 0);
    const next = new Date(start);
    next.setDate(next.getDate() + 1);
    return calendarEvents.value.flatMap(occurrence => {
      const event = eventsById.value.get(occurrence.id);
      if (!event || Date.parse(occurrence.starts_at) >= +next || Date.parse(occurrence.ends_at ?? occurrence.starts_at) < +start) return [];
      return [{ ...event, starts_at: occurrence.starts_at, ends_at: occurrence.ends_at }];
    });
  });

  const viewing = ref<CalendarEvent | null>(null);
  const viewEvent = computed(() => {
    const occurrence = viewing.value;
    const event = occurrence && eventsById.value.get(occurrence.id);
    return event && occurrence ? { ...event, starts_at: occurrence.starts_at, ends_at: occurrence.ends_at } : null;
  });
  const editing = ref<GuildEvent | null>(null);
  const formOpen = ref(false);
  const saving = ref(false);
  const formError = ref('');
  const form = ref({
    character_id: 0,
    title: '',
    description: '',
    starts_at: '',
    recurrence: 'once' as EventRecurrence,
    recurrence_ends_at: '',
    send_discord_notification: true,
  });

  function openForm(event?: CalendarEvent) {
    if (event ? !canEditEvent.value : !canAddEvent.value) return;
    const original = event ? eventsById.value.get(event.id) : null;
    if (event && !original) return;
    viewing.value = null;
    editing.value = original ?? null;
    form.value = {
      character_id: original?.created_by_character_id ?? guild.value?.my_characters?.[0]?.id ?? 0,
      title: original?.title ?? '',
      description: original?.description ?? '',
      starts_at: toDatetimeLocal(original?.starts_at ?? selectedDate.value.toISOString()),
      recurrence: original?.recurrence ?? 'once',
      recurrence_ends_at: original?.recurrence_ends_at ? toDatetimeLocal(original.recurrence_ends_at) : '',
      send_discord_notification: original?.send_discord_notification ?? true,
    };
    formError.value = '';
    formOpen.value = true;
  }

  async function submitForm() {
    if (saving.value || (editing.value ? !canEditEvent.value : !canAddEvent.value)) return;
    const fields = form.value;
    if (!fields.title.trim() || !fields.starts_at || (!editing.value && !fields.character_id)) {
      formError.value = 'Заполните обязательные поля.';
      return;
    }
    const start = fromDatetimeLocal(fields.starts_at);
    const until = fields.recurrence !== 'once' && fields.recurrence_ends_at ? fromDatetimeLocal(fields.recurrence_ends_at) : null;
    if (until && until < start) {
      formError.value = 'Дата окончания повторений должна быть не раньше начала события.';
      return;
    }
    const payload = {
      title: fields.title.trim(),
      description: fields.description.trim() || null,
      starts_at: start,
      recurrence: fields.recurrence === 'once' ? null : fields.recurrence,
      recurrence_ends_at: until,
      send_discord_notification: fields.send_discord_notification,
    };
    saving.value = true;
    formError.value = '';
    try {
      if (editing.value) {
        const event = editing.value;
        const duration = event.ends_at ? Date.parse(event.ends_at) - Date.parse(event.starts_at) : null;
        await eventsApi.update(guildId.value, event.id, {
          ...payload,
          ends_at: duration === null ? null : new Date(Date.parse(start) + duration).toISOString(),
        });
      } else {
        await eventsApi.create(guildId.value, { ...payload, character_id: fields.character_id });
      }
      formOpen.value = false;
      await loadEvents();
    } catch (cause) {
      formError.value = cause instanceof Error ? cause.message : 'Не удалось сохранить событие.';
    } finally {
      saving.value = false;
    }
  }

  const deleting = ref<GuildEvent | null>(null);
  const deleteBusy = ref(false);
  const deleteError = ref('');

  function askDelete(event: GuildEvent) {
    if (!canDeleteEvent.value) return;
    deleting.value = event;
    deleteError.value = '';
  }

  async function confirmDelete() {
    if (!deleting.value || deleteBusy.value || !canDeleteEvent.value) return;
    deleteBusy.value = true;
    deleteError.value = '';
    try {
      await eventsApi.delete(guildId.value, deleting.value.id);
      deleting.value = null;
      viewing.value = null;
      formOpen.value = false;
      await loadEvents();
    } catch (cause) {
      deleteError.value = cause instanceof Error ? cause.message : 'Не удалось удалить событие.';
    } finally {
      deleteBusy.value = false;
    }
  }

  useGuildEventsSocket({ guildId, onChanged: loadEvents });
  onMounted(loadPage);
  watch(() => route.query.date, value => {
    selectedDate.value = parseRouteCalendarDate(value) ?? new Date();
  });

  return {
    guild, canAddEvent, canEditEvent, canDeleteEvent, loading, error, notFound, loadPage,
    selectedDate, calendarEvents, eventsForSelectedDay, onViewRange, viewing, viewEvent,
    formOpen, editing, form, formError, saving, openForm, submitForm,
    deleting, deleteBusy, deleteError, askDelete, confirmDelete,
  };
}
