<script setup lang="ts">
import { computed } from 'vue';
import { CalendarDays, Coins } from '@lucide/vue';
import type { EventHistoryItem } from '@/shared/api/eventHistoryApi';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{ item: EventHistoryItem }>();
const auth = useAuthStore();
const date = computed(() => {
  if (!props.item.occurred_at) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: auth.user?.timezone || undefined,
  }).format(new Date(props.item.occurred_at));
});
</script>

<template>
  <section class="space-y-5">
    <h2 class="text-lg font-semibold">О событии</h2>
    <dl v-if="date || item.dkp?.base_points != null" class="flex flex-wrap gap-x-12 gap-y-4 rounded-xl bg-muted/40 p-4">
      <div v-if="date">
        <dt class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <CalendarDays class="size-4" aria-hidden="true" />
          Дата и время
        </dt>
        <dd class="mt-1 text-sm font-semibold">
          <time :datetime="item.occurred_at ?? undefined">{{ date }}</time>
        </dd>
      </div>
      <div v-if="item.dkp?.base_points != null">
        <dt class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Coins class="size-4" aria-hidden="true" />
          {{ item.dkp.distribute_to_participants ? 'Общий фонд ДКП' : 'ДКП за посещение' }}
        </dt>
        <dd class="mt-1 text-sm font-semibold tabular-nums">{{ item.dkp.base_points }}</dd>
      </div>
    </dl>
    <div v-if="item.description" class="space-y-2">
      <h3 class="text-sm font-medium">Описание</h3>
      <p class="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{{ item.description }}</p>
    </div>
    <p v-else-if="!date && item.dkp?.base_points == null" class="text-sm text-muted-foreground">
      Дополнительная информация не указана.
    </p>
  </section>
</template>
