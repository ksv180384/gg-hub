<script setup lang="ts">
import { CalendarDays, CalendarX2, Pencil, Repeat2, Trash2 } from '@lucide/vue';
import { recurrenceLabels } from '@/entities/guild-calendar/lib/recurrence';
import type { GuildEvent } from '@/shared/api/eventsApi';
import { Button, Card, Skeleton } from '@/shared/ui';

defineProps<{
  date: Date;
  events: GuildEvent[];
  loading: boolean;
  canEdit: boolean;
  canDelete: boolean;
}>();
const emit = defineEmits<{
  open: [event: GuildEvent];
  edit: [event: GuildEvent];
  delete: [event: GuildEvent];
}>();
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' });
const clock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });

function startsBeforeDay(iso: string, day: Date) {
  return Date.parse(iso) < new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
}
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <section aria-labelledby="calendar-agenda-title" :aria-busy="loading">
      <header class="flex items-center gap-3 border-b px-4 py-4 sm:px-6">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl border bg-muted/35">
          <CalendarDays class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <div>
          <h2 id="calendar-agenda-title" tabindex="-1" class="scroll-mt-20 text-lg font-semibold tracking-tight">
            События на {{ dateFormat.format(date) }}
          </h2>
          <p class="text-sm text-muted-foreground first-letter:uppercase">{{ weekday.format(date) }}</p>
        </div>
      </header>
      <div v-if="loading" role="status" class="grid gap-2 px-4 py-5 sm:px-6">
        <span class="sr-only">Загрузка событий…</span>
        <Skeleton class="h-4 w-40" />
        <Skeleton class="h-3 w-24" />
      </div>
      <ul v-else-if="events.length" aria-label="События выбранного дня" class="divide-y">
        <li
          v-for="event in events"
          :key="event.id + event.starts_at"
          class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6"
        >
          <button
            type="button"
            class="group flex min-h-10 min-w-0 flex-1 items-start gap-3 rounded-md text-left"
            :aria-label="'Открыть событие «' + event.title + '»'"
            @click="emit('open', event)"
          >
            <time
              :datetime="event.starts_at"
              class="mt-0.5 shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-semibold tabular-nums"
            >
              {{ startsBeforeDay(event.starts_at, date) ? 'Идёт' : clock.format(new Date(event.starts_at)) }}
            </time>
            <span class="grid min-w-0 gap-1">
              <span class="font-semibold wrap-anywhere group-hover:underline">{{ event.title }}</span>
              <span v-if="event.recurrence && event.recurrence !== 'once'" class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Repeat2 class="size-3.5" aria-hidden="true" />
                {{ recurrenceLabels[event.recurrence] }}
              </span>
              <span v-if="event.declined_characters?.length" class="text-xs text-muted-foreground wrap-anywhere">
                Не смогут прийти — {{ event.declined_characters.map(character => character.name).join(', ') }}
              </span>
            </span>
          </button>
          <div v-if="canEdit || canDelete" class="flex gap-1">
            <Button
              v-if="canEdit"
              size="icon"
              variant="ghost"
              :aria-label="'Редактировать «' + event.title + '»'"
              title="Редактировать"
              @click="emit('edit', event)"
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              v-if="canDelete"
              size="icon"
              variant="ghost"
              class="text-muted-foreground hover:text-destructive"
              :aria-label="'Удалить «' + event.title + '»'"
              title="Удалить"
              @click="emit('delete', event)"
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        </li>
      </ul>
      <p v-else class="flex items-center gap-3 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <CalendarX2 class="size-5 shrink-0" aria-hidden="true" />
        На этот день событий нет.
      </p>
    </section>
  </Card>
</template>
