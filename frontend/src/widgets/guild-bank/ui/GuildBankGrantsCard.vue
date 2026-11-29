<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, nextTick, ref, watch } from 'vue';
import BankItemTier from './BankItemTier.vue';
import { ChevronLeft, ChevronRight, History, PackageOpen, Search, Undo2 } from '@lucide/vue';
import { formatBankDateTime, grantedQuantity } from '@/features/guild-bank';
import type { GuildBankGrant, GuildBankItem } from '@/shared/api/guildBankApi';
import { Button, Card, Input } from '@/shared/ui';

const props = defineProps<{
  selectedItem: GuildBankItem;
  grants: GuildBankGrant[];
  filteredGrants: GuildBankGrant[];
  grantsLoading: boolean;
  grantsError: string;
  canGrantItems: boolean;
  revokingGrantId: number | null;
  dkpEnabled: boolean;
}>();

const grantsSearch = defineModel<string>('grantsSearch', { required: true });
const historyHeading = ref<HTMLHeadingElement | null>(null);
const pageSize = 10;
const page = ref(1);
const pageCount = computed(() => Math.max(1, Math.ceil(props.filteredGrants.length / pageSize)));
const visibleGrants = computed(() => {
  const offset = (page.value - 1) * pageSize;
  return props.filteredGrants.slice(offset, offset + pageSize);
});

watch([() => props.selectedItem.id, grantsSearch], () => {
  page.value = 1;
});
watch(pageCount, count => {
  page.value = Math.min(page.value, count);
});

async function goToPage(number: number) {
  page.value = number;
  await nextTick();
  historyHeading.value?.focus({ preventScroll: true });
  historyHeading.value?.scrollIntoView({ block: 'start' });
}

const emit = defineEmits<{
  grant: [];
  retry: [];
  revoke: [grant: GuildBankGrant];
}>();
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <section aria-labelledby="bank-selected-item">
      <header
        class="bank-item-surface grid gap-3 p-4 sm:p-5"
        :style="{ '--tier-color': selectedItem.tier?.color ?? 'var(--muted)' }"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-[1_1_10rem]">
            <h2 id="bank-selected-item" class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
              {{ selectedItem.name }}
            </h2>
            <BankItemTier class="mt-2" :tier="selectedItem.tier" />
          </div>
          <Button
            v-if="canGrantItems"
            size="sm"
            class="min-h-9 rounded-lg"
            :disabled="selectedItem.quantity === 0"
            @click="emit('grant')"
          >
            <PackageOpen aria-hidden="true" />
            Выдать
          </Button>
        </div>
        <p v-if="selectedItem.description?.trim()" class="text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
          {{ selectedItem.description }}
        </p>
        <dl class="item-stats mt-1 grid gap-3 rounded-xl bg-muted/45 px-4 py-3">
          <div>
            <dt class="text-xs text-muted-foreground">Остаток</dt>
            <dd class="mt-1 text-base leading-tight font-semibold tabular-nums">{{ selectedItem.quantity?.toLocaleString('ru-RU') ?? 'Без лимита' }}</dd>
          </div>
          <div v-if="dkpEnabled">
            <dt class="text-xs text-muted-foreground">Стоимость ДКП</dt>
            <dd class="mt-1 text-base leading-tight font-semibold tabular-nums">{{ selectedItem.dkp_cost ?? 0 }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Выдано за 3 месяца</dt>
            <dd class="mt-1 text-base leading-tight font-semibold tabular-nums">{{ grantedQuantity(selectedItem) }}</dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="bank-history" class="border-t">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5">
          <h3
            id="bank-history"
            ref="historyHeading"
            tabindex="-1"
            class="scroll-mt-20 text-base font-semibold tracking-tight"
          >
            История выдач
          </h3>
          <label v-if="grants.length" class="relative w-full sm:w-64">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              v-model="grantsSearch"
              type="search"
              aria-label="Поиск по участникам"
              placeholder="Поиск по участникам"
              class="h-10 rounded-lg pl-9"
            />
          </label>
        </div>

        <HistoryRetentionNote kind="grants" class="px-4 pt-2 sm:px-5" />
        <p v-if="grantsLoading" role="status" class="px-4 py-5 text-sm text-muted-foreground sm:px-5">Загрузка истории…</p>
        <div v-else-if="grantsError" class="grid justify-items-start gap-3 p-4 sm:p-5">
          <p role="alert" class="text-sm text-destructive">{{ grantsError }}</p>
          <Button variant="outline" size="sm" @click="emit('retry')">Повторить</Button>
        </div>
        <p v-else-if="!grants.length" class="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground sm:px-5">
          <History class="size-4 shrink-0" aria-hidden="true" />
          По этому предмету пока нет выдач.
        </p>
        <div v-else-if="!filteredGrants.length" class="grid justify-items-start gap-3 p-4 sm:p-5">
          <p role="status" class="text-sm text-muted-foreground">Выдачи не найдены.</p>
          <Button variant="outline" size="sm" @click="grantsSearch = ''">Сбросить поиск</Button>
        </div>
        <ul v-else aria-label="Выдачи предмета" class="mt-3 divide-y border-t">
          <li v-for="grant in visibleGrants" :key="grant.id" class="flex items-start gap-2 px-4 py-3.5 sm:px-5">
            <div class="grid min-w-0 flex-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <p class="text-sm font-semibold wrap-anywhere">
                {{ grant.received_by_character?.name ?? `Персонаж #${grant.received_by_character_id}` }}
                <span v-if="(grant.quantity ?? 1) > 1" class="ml-1 text-xs font-medium text-muted-foreground">
                  {{ grant.quantity }} шт.
                </span>
              </p>
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:text-sm">
                <time :datetime="grant.granted_at" class="tabular-nums">{{ formatBankDateTime(grant.granted_at) }}</time>
                <span v-if="grant.granted_by_character?.name" class="wrap-anywhere">
                  Выдал {{ grant.granted_by_character.name }}
                </span>
                <span v-if="dkpEnabled && grant.dkp_charged != null" class="font-medium tabular-nums sm:col-start-3">
                  {{ grant.dkp_charged ? '−' + grant.dkp_charged : 0 }} ДКП
                </span>
                <span v-else-if="dkpEnabled && selectedItem.dkp_cost != null" class="sm:col-start-3">
                  Цена за шт. {{ selectedItem.dkp_cost }} ДКП
                </span>
              </div>
              <p v-if="grant.reason?.trim()" class="sm:col-span-2 text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
                {{ grant.reason }}
              </p>
            </div>
            <Button
              v-if="canGrantItems"
              variant="ghost"
              size="icon"
              class="size-9 shrink-0 rounded-lg text-muted-foreground hover:text-destructive"
              title="Вернуть предмет"
              :aria-label="'Вернуть предмет — ' + (grant.received_by_character?.name ?? '#' + grant.received_by_character_id)"
              :disabled="revokingGrantId === grant.id"
              @click="emit('revoke', grant)"
            >
              <Undo2 aria-hidden="true" />
            </Button>
          </li>
        </ul>
        <nav
          v-if="!grantsLoading && !grantsError && pageCount > 1"
          aria-label="Страницы истории выдач"
          class="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5"
        >
          <span role="status" class="text-xs text-muted-foreground">Страница {{ page }} из {{ pageCount }}</span>
          <div class="flex gap-1.5">
            <Button variant="outline" size="sm" :disabled="page === 1" @click="goToPage(page - 1)">
              <ChevronLeft aria-hidden="true" />
              Назад
            </Button>
            <Button variant="outline" size="sm" :disabled="page === pageCount" @click="goToPage(page + 1)">
              Далее
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </nav>
      </section>
    </section>
  </Card>
</template>

<style scoped src="./bank-item-surface.css"></style>

<style scoped>
.item-stats {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.5rem), 1fr));
}
</style>
