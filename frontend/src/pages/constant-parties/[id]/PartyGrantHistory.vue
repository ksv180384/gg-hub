<script setup lang="ts">
import { computed } from 'vue';
import type { DateRange } from 'radix-vue';
import type { ConstantPartyStorageGrant } from '@/shared/api/constantPartiesApi';
import { Button, Card, DateGroupedList, DateRangePicker, SearchFilterCard, Spinner } from '@/shared/ui';
import { groupPartyDates } from './groupPartyDates';

const props = defineProps<{
  grants: ConstantPartyStorageGrant[];
  filteredCount: number;
  quantity: number;
  loading: boolean;
}>();
const search = defineModel<string>('search', { required: true });
const range = defineModel<DateRange>('range', { required: true });
const emit = defineEmits<{ more: [] }>();
const days = computed(() => groupPartyDates(props.grants, grant => grant.granted_at));
const time = new Intl.DateTimeFormat('ru-RU', { timeStyle: 'medium' });

function grantTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? time.format(timestamp) : '';
}
</script>

<template>
  <section aria-labelledby="party-grant-title" class="grid min-w-0 gap-3">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="party-grant-title" class="font-semibold">История полученных предметов</h2>
      <span v-if="!loading" class="text-xs text-muted-foreground">Всего предметов: {{ quantity }}</span>
    </div>
    <SearchFilterCard
      v-model="search"
      search-id="party-grant-search"
      panel-id="party-grant-filters"
      label="Поиск предметов"
      :active-count="range.start || range.end ? 1 : 0"
    >
      <div class="grid gap-2">
        <span class="text-sm font-medium">Период выдачи</span>
        <DateRangePicker v-model="range" content-class="reading-theme" />
      </div>
    </SearchFilterCard>
    <Card class="min-w-0 overflow-clip rounded-2xl shadow-none">
      <p v-if="loading" role="status" class="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
        <Spinner /> Загрузка истории…
      </p>
      <p v-else-if="!grants.length" class="p-6 text-center text-sm text-muted-foreground">
        Полученных предметов не найдено.
      </p>
      <template v-else>
        <DateGroupedList v-slot="{ rows }" :groups="days">
          <ul class="divide-y">
            <li v-for="grant in rows" :key="grant.id" class="flex items-start justify-between gap-3 px-4 py-3">
              <div class="min-w-0">
                <p class="text-sm font-semibold wrap-anywhere">{{ grant.item?.name || 'Предмет' }}</p>
                <p v-if="grant.granted_by_character" class="mt-1 text-xs text-muted-foreground wrap-anywhere">
                  Выдал {{ grant.granted_by_character.name }}
                </p>
                <p v-if="grant.reason" class="mt-1 text-sm whitespace-pre-line wrap-anywhere">{{ grant.reason }}</p>
              </div>
              <div class="shrink-0 text-right tabular-nums">
                <p class="text-sm font-semibold">{{ grant.quantity }} шт.</p>
                <time v-if="grant.granted_at" :datetime="grant.granted_at" class="text-xs text-muted-foreground">
                  {{ grantTime(grant.granted_at) }}
                </time>
              </div>
            </li>
          </ul>
        </DateGroupedList>
        <footer class="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
          Показано {{ grants.length }} из {{ filteredCount }}
          <Button v-if="grants.length < filteredCount" variant="outline" size="sm" @click="emit('more')">
            Показать ещё
          </Button>
        </footer>
      </template>
    </Card>
  </section>
</template>
