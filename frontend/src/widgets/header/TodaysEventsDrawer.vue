<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowUpRight, CalendarDays, CalendarX2, RotateCcw } from '@lucide/vue';
import { Button, Card, Spinner } from '@/shared/ui';
import { useTodaysGuildEvents, type TodaysGuildEventOccurrence } from '@/features/todays-guild-events';
import { eventsApi } from '@/shared/api/eventsApi';
import HeaderDrawer from './HeaderDrawer.vue';

const todays = reactive(useTodaysGuildEvents());
const decliningId = ref<number | null>(null);
const declineError = ref<{ id: number; message: string } | null>(null);
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
const dateLabel = computed(() => todays.open ? dateFormat.format(new Date()) : '');

async function decline(event: TodaysGuildEventOccurrence) {
  if (decliningId.value !== null) return;
  decliningId.value = event.id;
  declineError.value = null;
  try {
    await eventsApi.decline(event.guild_id, event.id);
    await todays.reload();
  } catch (cause) {
    declineError.value = {
      id: event.id,
      message: cause instanceof Error ? cause.message : 'Не удалось отправить ответ.',
    };
  } finally {
    decliningId.value = null;
  }
}
</script>

<template>
  <HeaderDrawer
    v-model:open="todays.open"
    title="События сегодня"
    caption="Сегодня"
    :icon="CalendarDays"
    :count="todays.count"
    :subtitle="dateLabel"
    :loading="todays.loading && !todays.count"
    :error="todays.error"
    :empty="!todays.count"
    empty-text="Сегодня нет событий."
    @retry="todays.reload"
  >
    <ul class="grid gap-3">
      <li v-for="event in todays.occurrences" :key="event.id + '-' + event.occurrence_starts_at">
        <Card class="rounded-2xl p-4 shadow-none md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-x-3">
          <RouterLink
            :to="{ name: 'guild-calendar', params: { id: event.guild_id } }"
            class="group flex items-start gap-3 rounded-md focus-visible:outline-ring"
            @click="todays.open = false"
          >
            <time
              :datetime="event.occurrence_starts_at"
              class="grid min-h-11 min-w-16 shrink-0 place-items-center rounded-xl bg-muted px-2 text-base font-semibold tabular-nums"
            >
              {{ timeFormat.format(new Date(event.occurrence_starts_at)) }}
            </time>
            <div class="min-w-0 space-y-1">
              <h3 class="text-base leading-snug font-semibold wrap-anywhere group-hover:underline">
                {{ event.title }}
                <ArrowUpRight class="inline size-3.5 text-muted-foreground" aria-hidden="true" />
              </h3>
              <p v-if="event.guild || event.game" class="text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                {{ [event.guild?.name, event.game?.name].filter(Boolean).join(' · ') }}
              </p>
            </div>
          </RouterLink>
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2 border-t pt-3 md:mt-0 md:flex-col md:items-end md:border-0 md:pt-0">
            <span v-if="event.my_declined" class="mr-auto text-xs font-medium text-muted-foreground">Вы отказались</span>
            <Button
              variant="outline"
              class="min-h-11 rounded-xl px-3 text-sm"
              :disabled="decliningId !== null"
              @click="decline(event)"
            >
              <Spinner v-if="decliningId === event.id" class="size-4" />
              <component :is="event.my_declined ? RotateCcw : CalendarX2" v-else aria-hidden="true" />
              {{ event.my_declined ? 'Отменить отказ' : 'Не смогу' }}
            </Button>
          </div>
          <p v-if="declineError?.id === event.id" role="alert" class="mt-2 text-sm text-destructive md:col-span-2">
            {{ declineError.message }}
          </p>
        </Card>
      </li>
    </ul>
  </HeaderDrawer>
</template>

