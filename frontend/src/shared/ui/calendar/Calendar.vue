<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Plus } from '@lucide/vue';
import Button from '../button/Button.vue';

export interface CalendarEvent {
  id: number;
  title: string;
  starts_at: string;
  ends_at: string | null;
}

const props = withDefaults(defineProps<{
  modelValue?: Date;
  selectedDate?: Date | null;
  showNewEventButton?: boolean;
  events?: CalendarEvent[];
}>(), { showNewEventButton: true, events: () => [] });

const emit = defineEmits<{
  'update:modelValue': [value: Date];
  'select-date': [date: Date];
  'new-event': [];
  'show-agenda': [];
  'view-range': [from: Date, to: Date];
  'click-event': [event: CalendarEvent];
}>();

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long' });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const navigation = [
  { months: -12, label: 'Предыдущий год', icon: ChevronsLeft },
  { months: -1, label: 'Предыдущий месяц', icon: ChevronLeft },
  { months: 1, label: 'Следующий месяц', icon: ChevronRight },
  { months: 12, label: 'Следующий год', icon: ChevronsRight },
];
function dayStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

const selected = computed(() => props.selectedDate ?? props.modelValue);
const anchor = ref(selected.value ?? new Date());
watch(selected, date => {
  if (date) anchor.value = date;
});
const year = computed(() => anchor.value.getFullYear());
const month = computed(() => anchor.value.getMonth());
const monthTitle = computed(() => monthFormat.format(anchor.value) + ' ' + year.value);
const days = computed(() => {
  const first = new Date(year.value, month.value, 1);
  const padding = (first.getDay() + 6) % 7;
  const length = new Date(year.value, month.value + 1, 0).getDate();
  return Array.from({ length: Math.ceil((length + padding) / 7) * 7 }, (_, index) =>
    new Date(year.value, month.value, 1 - padding + index)
  );
});
watch(days, cells => emit('view-range', cells[0]!, cells[cells.length - 1]!), { immediate: true });

const cells = computed(() => {
  const today = dayStart(new Date()).getTime();
  const chosen = selected.value && dayStart(selected.value).getTime();
  const occurrences = props.events.map(event => ({
    event,
    start: dayStart(new Date(event.starts_at)).getTime(),
    end: dayStart(new Date(event.ends_at ?? event.starts_at)).getTime(),
  }));
  return days.value.map(date => ({
    date,
    label: dateFormat.format(date),
    current: date.getMonth() === month.value,
    today: +date === today,
    selected: +date === chosen,
    events: occurrences.filter(item => item.start <= +date && item.end >= +date).map(item => item.event),
  }));
});

function select(date: Date) {
  anchor.value = date;
  emit('select-date', date);
  emit('update:modelValue', date);
}

function showAgenda(date: Date) {
  select(date);
  emit('show-agenda');
}

function move(months: number) {
  const lastDay = new Date(year.value, month.value + months + 1, 0).getDate();
  select(new Date(year.value, month.value + months, Math.min(anchor.value.getDate(), lastDay)));
}
</script>

<template>
  <section aria-label="Календарная сетка" class="min-w-0">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b px-4 py-4 sm:px-6">
      <h2 aria-live="polite" class="text-xl font-semibold tracking-tight first-letter:uppercase">{{ monthTitle }}</h2>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" class="h-9" @click="select(new Date())">Сегодня</Button>
        <nav aria-label="Навигация по календарю" class="flex items-center rounded-lg border p-0.5">
          <Button
            v-for="step in navigation"
            :key="step.months"
            variant="ghost"
            size="icon"
            class="size-8"
            :aria-label="step.label"
            :title="step.label"
            @click="move(step.months)"
          >
            <component :is="step.icon" aria-hidden="true" />
          </Button>
        </nav>
        <Button v-if="showNewEventButton" size="sm" class="h-9" @click="emit('new-event')">
          <Plus aria-hidden="true" />
          Добавить событие
        </Button>
      </div>
    </header>
    <div aria-hidden="true" class="grid grid-cols-7 bg-muted/30 text-center text-xs font-medium text-muted-foreground">
      <span v-for="name in weekdays" :key="name" class="py-2">{{ name }}</span>
    </div>
    <div class="grid grid-cols-7">
      <div
        v-for="cell in cells"
        :key="cell.date.getTime()"
        class="day relative flex min-w-0 flex-col items-center gap-1 border-t border-r p-1 sm:items-stretch sm:p-1.5"
        :class="{
          'bg-muted/35 text-muted-foreground': !cell.current,
          'bg-accent/45': cell.selected,
        }"
      >
        <button
          type="button"
          class="day-target group flex items-center justify-center sm:self-start"
          :aria-label="cell.label + (cell.events.length ? ', событий ' + cell.events.length : '')"
          :aria-pressed="cell.selected"
          :aria-current="cell.today ? 'date' : undefined"
          @click="select(cell.date)"
        >
          <span
            class="grid size-7 place-items-center rounded-full text-sm font-medium tabular-nums"
            :class="cell.selected ? 'bg-foreground text-background' : cell.today ? 'ring-1 ring-foreground' : 'group-hover:bg-muted'"
          >
            {{ cell.date.getDate() }}
          </span>
        </button>
        <template v-if="cell.events.length">
          <span aria-hidden="true" class="pointer-events-none inline-flex items-center gap-1 text-[10px] font-semibold text-teal-800 sm:hidden dark:text-teal-300">
            <span class="size-1.5 rounded-full bg-current" />
            {{ cell.events.length }}
          </span>
          <div class="hidden min-w-0 space-y-1 sm:block">
            <button
              v-for="event in cell.events.slice(0, 2)"
              :key="event.id + event.starts_at"
              type="button"
              class="relative block w-full truncate rounded border-s-2 border-teal-500 bg-teal-50 px-1.5 py-0.5 text-left text-xs font-medium text-teal-800 hover:underline dark:bg-teal-400/15 dark:text-teal-200"
              :title="event.title"
              @click="emit('click-event', event)"
            >
              {{ event.title }}
            </button>
            <button
              v-if="cell.events.length > 2"
              type="button"
              class="relative block rounded px-1 text-xs font-medium text-muted-foreground hover:underline"
              :aria-label="'Все события за ' + cell.label"
              @click="showAgenda(cell.date)"
            >
              Ещё {{ cell.events.length - 2 }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.day {
  min-height: 3.25rem;
}
.day:nth-child(7n) {
  border-right: 0;
}
.day-target::after {
  position: absolute;
  inset: 0;
  content: '';
}
.day:has(.day-target:focus-visible) {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}
@media (min-width: 40rem) {
  .day {
    min-height: 4.75rem;
  }
}
</style>
