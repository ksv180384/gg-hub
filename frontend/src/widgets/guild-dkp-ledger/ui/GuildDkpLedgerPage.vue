<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, reactive, ref } from 'vue';
import { ArrowLeft, ChevronDown, History, ListFilter, RotateCcw, Search, UserRound, X } from '@lucide/vue';
import { useGuildDkpLedger } from '@/features/guild-dkp';
import { Button, Card, DateRangePicker, Input, Label, Select, Skeleton, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildDkpLedgerEntries from './GuildDkpLedgerEntries.vue';

const model = reactive(useGuildDkpLedger());
const filtersOpen = ref(false);
const eventOptions = computed(() => [
  { value: model.eventTitleFilterAll, label: 'Все события' },
  ...model.eventTitleSelectOptions,
]);
const sourceOptions = computed(() => [
  { value: model.sourceFilterAll, label: 'Все источники' },
  ...model.ledgerSourceSelectOptions,
]);
</script>

<template>
  <JournalFeed aria-labelledby="ledger-title">
    <header class="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
      <h1 id="ledger-title" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        История ДКП
      </h1>
      <RouterLink
        :to="{ name: 'guild-bank', params: { id: model.guildId } }"
        class="reading-link inline-flex min-h-10 items-center gap-2 rounded text-sm"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        К хранилищу
      </RouterLink>
    </header>
    <HistoryRetentionNote kind="ledger" />

    <Card v-if="model.loading" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none sm:p-6">
      <span class="sr-only">Загрузка истории ДКП…</span>
      <Skeleton class="h-6 w-1/3" />
      <Skeleton class="h-9 w-full rounded-lg" />
      <Skeleton class="h-16 w-full rounded-lg" />
    </Card>
    <Card v-else-if="!model.dkpEnabled" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none sm:p-6">
      <template v-if="model.error">
        <p role="alert" class="text-sm">{{ model.error }}</p>
        <Button variant="outline" size="sm" @click="model.loadPage()">Повторить</Button>
      </template>
      <p v-else role="status" class="text-sm text-muted-foreground">Система ДКП отключена в этой гильдии.</p>
    </Card>
    <Card v-else class="ledger-card min-w-0 overflow-clip rounded-2xl shadow-none">
      <section aria-labelledby="ledger-operations">
        <header class="grid gap-4 p-4 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="ledger-operations" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
              Операции
              <span
                v-if="!model.filtersLoading && !model.error"
                class="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
              >
                {{ model.ledgerTotal.toLocaleString('ru-RU') }}
              </span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              class="text-muted-foreground"
              aria-label="Сбросить фильтр"
              :disabled="!model.hasActiveFilters"
              @click="model.resetLedgerFilters"
            >
              <RotateCcw aria-hidden="true" />
              Сбросить
            </Button>
          </div>

          <div class="ledger-filters">
            <div class="grid min-w-0 gap-1.5">
              <Label for="ledger-nickname">Ник пользователя</Label>
              <div class="relative">
                <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="ledger-nickname"
                  v-model="model.userNameFilter"
                  type="search"
                  placeholder="Поиск по нику"
                  class="pl-9"
                />
              </div>
            </div>
            <Button
              class="ledger-filter-toggle self-end"
              variant="outline"
              aria-controls="ledger-filters"
              :aria-expanded="filtersOpen"
              @click="filtersOpen = !filtersOpen"
            >
              <ListFilter aria-hidden="true" />
              Фильтры
              <span v-if="model.advancedFilterCount" class="tabular-nums">{{ model.advancedFilterCount }}</span>
              <ChevronDown class="size-3.5" :class="{ 'rotate-180': filtersOpen }" aria-hidden="true" />
            </Button>
            <div id="ledger-filters" class="ledger-extra" :class="{ 'is-open': filtersOpen }">
              <div class="grid min-w-0 gap-1.5" role="group" aria-label="Период операций">
                <span class="text-sm leading-none font-medium">Период</span>
                <DateRangePicker v-model="model.dateRange" content-class="reading-theme" />
              </div>
              <div class="grid min-w-0 gap-1.5">
                <Label for="ledger-source">Источник</Label>
                <Select
                  id="ledger-source"
                  v-model="model.sourceFilter"
                  :options="sourceOptions"
                  content-class="reading-theme max-w-[min(20rem,92vw)]"
                />
              </div>
              <div class="grid min-w-0 gap-1.5">
                <Label for="ledger-event">Событие</Label>
                <Select
                  id="ledger-event"
                  v-model="model.eventTitleFilter"
                  :options="eventOptions"
                  content-class="reading-theme max-w-[min(20rem,92vw)]"
                />
              </div>
            </div>
          </div>

          <Button
            v-if="model.recipientLabel"
            variant="secondary"
            size="sm"
            class="h-auto min-h-9 max-w-full justify-self-start rounded-full"
            :aria-label="'Снять фильтр по участнику «' + model.recipientLabel + '»'"
            @click="model.clearRecipient"
          >
            <UserRound aria-hidden="true" />
            <span class="min-w-0 whitespace-normal wrap-anywhere">Участник · {{ model.recipientLabel }}</span>
            <X class="size-3.5" aria-hidden="true" />
          </Button>
        </header>

        <div v-if="model.filtersLoading" role="status" class="flex items-center gap-2 border-t p-5 text-sm text-muted-foreground">
          <Spinner class="size-4" />
          Загрузка операций…
        </div>
        <div v-else-if="model.error" class="grid justify-items-start gap-3 border-t p-5">
          <p role="alert" class="text-sm">{{ model.error }}</p>
          <Button variant="outline" size="sm" @click="model.loadPage('filters')">Повторить</Button>
        </div>
        <div v-else-if="!model.entries.length" class="grid justify-items-center gap-3 border-t px-5 py-10 text-center">
          <History class="size-6 text-muted-foreground" aria-hidden="true" />
          <p role="status" class="text-sm text-muted-foreground">
            {{ model.hasActiveFilters ? 'По заданным фильтрам операций нет.' : 'В гильдии пока нет операций ДКП.' }}
          </p>
        </div>
        <GuildDkpLedgerEntries v-else :entries="model.entries" />

        <footer v-if="model.canLoadMoreLedger || model.ledgerLoadingMore" class="grid gap-2 border-t p-4 sm:px-6">
          <p v-if="model.loadMoreError" role="alert" class="text-sm text-destructive">{{ model.loadMoreError }}</p>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-muted-foreground">
              Показано {{ model.entries.length.toLocaleString('ru-RU') }} из {{ model.ledgerTotal.toLocaleString('ru-RU') }}
            </span>
            <Button variant="outline" size="sm" :disabled="model.ledgerLoadingMore" @click="model.loadMoreLedger">
              <Spinner v-if="model.ledgerLoadingMore" class="size-4" />
              {{ model.ledgerLoadingMore ? 'Загрузка…' : model.loadMoreError ? 'Повторить загрузку' : 'Загрузить ещё' }}
            </Button>
          </div>
        </footer>
      </section>
    </Card>
  </JournalFeed>
</template>

<style scoped>
.ledger-card {
  container-type: inline-size;
}

.ledger-filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.75rem;
}

.ledger-extra {
  display: none;
  grid-column: 1 / -1;
  gap: 0.75rem;
}

.ledger-extra.is-open {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
}

@container (min-width: 42rem) {
  .ledger-filters {
    grid-template-columns: 1.2fr 1.2fr 1fr 1fr;
  }

  .ledger-extra,
  .ledger-extra.is-open {
    display: contents;
  }

  .ledger-filter-toggle {
    display: none;
  }
}
</style>
