<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ChevronLeft, ChevronRight, Compass, Inbox, RefreshCw } from '@lucide/vue';
import { guildsApi, type UserApplicationState } from '@/shared/api/guildsApi';
import { Badge, Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';
import ApplicationListRow from './ApplicationListRow.vue';

type HistoryFilter = 'all' | UserApplicationState;

const filters = [
  { value: 'all', label: 'Все' },
  { value: 'active', label: 'Активные' },
  { value: 'closed', label: 'Завершённые' },
] as const;

const emptyLabels: Record<HistoryFilter, string> = {
  all: 'У вас пока нет заявок и приглашений',
  active: 'Активных заявок и приглашений нет',
  closed: 'Завершённых заявок и приглашений пока нет',
};

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const filter = computed<HistoryFilter>(() => {
  const value = route.query.state;
  return value === 'active' || value === 'closed' ? value : 'all';
});
const page = computed(() => {
  const value = Number(route.query.page);
  return typeof route.query.page === 'string' && Number.isSafeInteger(value) && value > 0 ? value : 1;
});

const result = ref<Awaited<ReturnType<typeof guildsApi.getMyGuildApplicationsList>> | null>(null);
const failed = ref(false);
const retry = ref(0);

function historyLocation(state: HistoryFilter, pageNumber = 1) {
  return {
    name: 'user-applications',
    query: {
      ...route.query,
      state: state === 'all' ? undefined : state,
      page: pageNumber === 1 ? undefined : String(pageNumber),
    },
  };
}

onMounted(() => {
  watch([filter, page, retry], async ([state, pageNumber], _, onCleanup) => {
    if (route.name !== 'user-applications') return;
    let current = true;
    onCleanup(() => {
      current = false;
    });
    result.value = null;
    failed.value = false;
    try {
      const response = await guildsApi.getMyGuildApplicationsList({
        page: pageNumber,
        state: state === 'all' ? undefined : state,
      });
      if (!current) return;
      if (pageNumber > response.meta.last_page) {
        await router.replace(historyLocation(state, Math.max(1, response.meta.last_page)));
        return;
      }
      result.value = response;
    } catch {
      if (current) failed.value = true;
    }
  }, { immediate: true });
});
</script>

<template>
  <JournalFeed aria-labelledby="history-heading">
    <header class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <h1 id="history-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">
        Мои заявки и приглашения
      </h1>
      <Button as-child variant="outline" class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: 'guilds' }">
          <Compass aria-hidden="true" />
          Каталог гильдий
        </RouterLink>
      </Button>
    </header>
    <HistoryRetentionNote kind="applications" />

    <div class="grid min-w-0 gap-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Фильтр по состоянию"
          class="inline-flex max-w-full flex-wrap gap-1 rounded-xl border bg-muted/50 p-1"
        >
          <Button
            v-for="item in filters"
            :key="item.value"
            variant="ghost"
            size="sm"
            class="h-10 rounded-lg px-3 sm:text-sm"
            :class="item.value === filter && 'bg-foreground text-background hover:bg-foreground hover:text-background'"
            :aria-pressed="item.value === filter"
            @click="item.value !== filter && router.push(historyLocation(item.value))"
          >
            {{ item.label }}
          </Button>
        </div>
        <p v-if="result" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
          Записей
          <Badge variant="outline" class="rounded-full px-2 tabular-nums">{{ result.meta.total }}</Badge>
        </p>
      </div>

      <Card class="overflow-hidden rounded-2xl shadow-none">
        <div v-if="failed" class="grid justify-items-center gap-4 px-5 py-12 text-center">
          <p role="alert" class="font-medium">Не удалось загрузить заявки и приглашения.</p>
          <Button variant="outline" @click="retry++">
            <RefreshCw aria-hidden="true" />
            Повторить
          </Button>
        </div>
        <div v-else-if="!result" role="status" class="divide-y divide-border">
          <span class="sr-only">Загрузка заявок и приглашений…</span>
          <div v-for="i in 3" :key="i" aria-hidden="true" class="flex items-center gap-4 px-4 py-5 sm:px-6">
            <Skeleton class="size-11 shrink-0 rounded-xl" />
            <div class="grid flex-1 gap-2">
              <Skeleton class="h-3 w-20" />
              <Skeleton class="h-4 w-1/3" />
              <Skeleton class="h-3 w-2/5" />
            </div>
          </div>
        </div>
        <div v-else-if="!result.applications.length" class="grid justify-items-center gap-3 px-5 py-12 text-center">
          <span class="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
            <Inbox class="size-6" aria-hidden="true" />
          </span>
          <p class="font-medium">{{ emptyLabels[filter] }}</p>
          <Button v-if="filter !== 'all'" variant="outline" @click="router.push(historyLocation('all'))">
            Показать все записи
          </Button>
        </div>
        <ul v-else aria-label="Заявки и приглашения" class="divide-y divide-border">
          <ApplicationListRow
            v-for="entry in result.applications"
            :key="entry.id"
            :application="entry"
            :timezone="auth.user?.timezone ?? undefined"
          />
        </ul>
      </Card>

      <nav
        v-if="result && result.meta.last_page > 1"
        aria-label="Страницы истории"
        class="flex items-center justify-between gap-2"
      >
        <Button
          variant="outline"
          size="icon"
          class="size-11 rounded-lg"
          aria-label="Предыдущая страница"
          :disabled="page <= 1"
          @click="router.push(historyLocation(filter, page - 1))"
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span class="text-sm text-muted-foreground tabular-nums">
          Страница {{ page }} из {{ result.meta.last_page }}
        </span>
        <Button
          variant="outline"
          size="icon"
          class="size-11 rounded-lg"
          aria-label="Следующая страница"
          :disabled="page >= result.meta.last_page"
          @click="router.push(historyLocation(filter, page + 1))"
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>
    </div>
  </JournalFeed>
</template>
