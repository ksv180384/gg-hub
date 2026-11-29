<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { nextTick, reactive, ref } from 'vue';
import { ChevronLeft, ChevronRight, History, Search } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import { useGuildActivityLog } from '@/features/guild-activity/model/useGuildActivityLog';
import NotFoundPage from '@/pages/not-found/index.vue';
import {
  Button,
  Card,
  DateRangePicker,
  Input,
  Label,
  SearchFilterCard,
  Select,
  Skeleton,
  Spinner,
} from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildActivityTimeline from './GuildActivityTimeline.vue';

const props = defineProps<{ guildId: number }>();
const model = reactive(useGuildActivityLog(props.guildId));
const timelineHeading = ref<HTMLHeadingElement | null>(null);

async function changePage(page: number) {
  await model.loadPage(page);
  if (model.error || model.currentPage !== page) return;
  await nextTick();
  timelineHeading.value?.focus({ preventScroll: true });
  timelineHeading.value?.scrollIntoView({ block: 'start' });
}
</script>

<template>
  <NotFoundPage v-if="model.unavailable" />
  <JournalFeed v-else aria-labelledby="activity-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h1 id="activity-title" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        История гильдии
      </h1>
      <GuildIdentityLink v-if="model.guild?.name" :guild="model.guild" class="ml-auto" />
      <Button
        v-else-if="model.guildLoadFailed"
        variant="link"
        size="sm"
        class="ml-auto reading-link"
        @click="model.loadGuild"
      >
        Повторить загрузку гильдии
      </Button>
    </header>
    <HistoryRetentionNote kind="activity" />

    <div class="grid min-w-0 gap-4">
      <SearchFilterCard
        v-model="model.searchFilter"
        search-id="guild-activity-search"
        panel-id="guild-activity-filters"
        label="Поиск по истории"
        placeholder="Поиск по описанию или объекту"
        :active-count="model.extraFilterCount"
      >
        <div class="grid min-w-0 gap-1.5">
          <Label for="guild-activity-category">Раздел</Label>
          <Select
            id="guild-activity-category"
            v-model="model.categoryFilter"
            :options="model.categoryOptions"
            trigger-class="h-10 min-w-0 rounded-lg"
            content-class="reading-theme"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="guild-activity-actor">Инициатор</Label>
          <Input
            id="guild-activity-actor"
            v-model="model.actorNameFilter"
            placeholder="Имя пользователя"
            class="h-10 rounded-lg"
          />
        </div>
        <div role="group" aria-labelledby="activity-period" class="grid min-w-0 gap-1.5">
          <span id="activity-period" class="text-sm font-medium leading-none">Период</span>
          <DateRangePicker
            v-model="model.dateRangeFilter"
            trigger-class="h-10 rounded-lg bg-muted/25 text-sm hover:border-primary/25 hover:bg-background"
            content-class="reading-theme"
          />
        </div>
      </SearchFilterCard>

      <Card class="min-w-0 overflow-clip rounded-2xl shadow-none">
        <div
          class="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-6"
          :class="{ 'border-b': !model.logs.length }"
        >
          <h2 ref="timelineHeading" tabindex="-1" class="scroll-mt-20 font-semibold tracking-tight">
            Лента действий
          </h2>
          <Button
            v-if="model.hasActiveFilters"
            variant="link"
            size="sm"
            class="reading-link px-1"
            @click="model.resetFilters"
          >
            Сбросить фильтры
          </Button>
        </div>

        <div :aria-busy="model.loading">
          <div v-if="model.error" role="alert" class="grid justify-items-start gap-3 px-4 py-6 sm:px-6">
            <p class="text-sm">{{ model.error }}</p>
            <Button variant="outline" size="sm" @click="model.retry">Повторить</Button>
          </div>
          <div
            v-else-if="model.loading && !model.logs.length"
            role="status"
            class="grid gap-4 p-4 sm:p-6"
          >
            <span class="sr-only">Загрузка истории…</span>
            <Skeleton class="h-4 w-32" />
            <Skeleton v-for="n in 3" :key="n" class="h-12 w-full rounded-xl" />
          </div>
          <GuildActivityTimeline v-else-if="model.logs.length" :entries="model.logs" />
          <div v-else role="status" class="grid justify-items-center gap-3 px-4 py-10 text-center">
            <span class="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
              <component :is="model.hasActiveFilters ? Search : History" class="size-5" aria-hidden="true" />
            </span>
            <p class="text-sm font-medium">
              {{ model.hasActiveFilters ? 'По заданным фильтрам ничего не найдено.' : 'История гильдии пока пуста.' }}
            </p>
          </div>
        </div>

        <nav
          v-if="!model.error && model.logs.length"
          aria-label="Страницы истории"
          class="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6"
        >
          <span class="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
            Страница {{ model.currentPage }}
            <Spinner v-if="model.loading" class="size-4" />
          </span>
          <div class="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="model.loading || model.currentPage <= 1"
              @click="changePage(model.currentPage - 1)"
            >
              <ChevronLeft aria-hidden="true" />
              Назад
            </Button>
            <Button
              variant="outline"
              size="sm"
              :disabled="model.loading || !model.hasMorePages"
              @click="changePage(model.currentPage + 1)"
            >
              Вперёд
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </nav>
      </Card>
    </div>
  </JournalFeed>
</template>
