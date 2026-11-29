<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ChevronLeft, ChevronRight, Inbox, LockKeyhole, RefreshCw, RotateCcw, Search } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import ApplicationListRow from '@/pages/applications/ApplicationListRow.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild, type GuildApplicationItem } from '@/shared/api/guildsApi';
import { Button, Card, Input, Label, Select, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';

type StatusFilter = 'all' | GuildApplicationItem['status'];
type KindFilter = 'all' | NonNullable<GuildApplicationItem['kind']>;
const kinds: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'application', label: 'Заявки' },
  { value: 'invitation', label: 'Приглашения' },
];
const statuses: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Все статусы' },
  { value: 'pending', label: 'На рассмотрении' },
  { value: 'invitation', label: 'Приглашение отправлено' },
  { value: 'approved', label: 'Принятые' },
  { value: 'rejected', label: 'Отклонённые' },
  { value: 'revoked', label: 'Приглашение отозвано' },
  { value: 'withdrawn', label: 'Заявка отозвана' },
];

const props = defineProps<{ guildId: number }>();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const guild = ref<Guild | null>(null);
const validGuild = computed(() => Number.isSafeInteger(props.guildId) && props.guildId > 0);
const status = computed(() => statuses.find(item => item.value === route.query.status)?.value ?? 'all');
const kind = computed(() => kinds.find(item => item.value === route.query.kind)?.value ?? 'all');
const name = computed(() => typeof route.query.character_name === 'string' ? route.query.character_name.trim() : '');
const page = computed(() => {
  const value = Number(route.query.page);
  return typeof route.query.page === 'string' && Number.isSafeInteger(value) && value > 0 ? value : 1;
});
const draft = ref(name.value);
const hasFilters = computed(() => !!name.value || status.value !== 'all' || kind.value !== 'all');
const result = ref<Awaited<ReturnType<typeof guildsApi.getGuildApplications>> | null>(null);
const error = ref<ApiError | null>(null);
const retry = ref(0);
let searchTimer: ReturnType<typeof setTimeout>;

function location(next: { status?: string; kind?: KindFilter; name?: string; page?: number } = {}) {
  const nextStatus = next.status ?? status.value;
  const nextKind = next.kind ?? kind.value;
  return {
    name: 'guild-applications',
    params: { id: props.guildId },
    query: {
      ...route.query,
      status: nextStatus === 'all' ? undefined : nextStatus,
      kind: nextKind === 'all' ? undefined : nextKind,
      character_name: (next.name ?? name.value).trim() || undefined,
      page: next.page && next.page > 1 ? String(next.page) : undefined,
    },
  };
}

function updateSearch(value: string | number) {
  draft.value = String(value);
  clearTimeout(searchTimer);
  if (draft.value.trim() !== name.value) {
    searchTimer = setTimeout(() => router.replace(location({ name: draft.value })), 300);
  }
}

function applyFilters(next: { status?: string; kind?: KindFilter; name?: string }) {
  clearTimeout(searchTimer);
  draft.value = next.name ?? draft.value;
  router.push(location({ ...next, name: draft.value }));
}

function resetFilters() {
  applyFilters({ status: 'all', kind: 'all', name: '' });
}

onMounted(() => {
  if (!validGuild.value) return;
  guildsApi.getGuild(props.guildId)
    .then(value => { guild.value = value; })
    .catch(() => { /* The list can still be used without its guild link. */ });
  watch([status, kind, name, page, retry], async ([state, type, term, number], _, onCleanup) => {
    if (route.name !== 'guild-applications' || Number(route.params.id) !== props.guildId) return;
    let current = true;
    onCleanup(() => { current = false; });
    clearTimeout(searchTimer);
    draft.value = term;
    result.value = null;
    error.value = null;
    try {
      const response = await guildsApi.getGuildApplications(props.guildId, {
        page: number,
        status: state === 'all' ? undefined : state,
        kind: type === 'all' ? undefined : type,
        character_name: term || undefined,
      });
      if (!current) return;
      const lastPage = Math.max(1, response.meta.last_page);
      if (number > lastPage) {
        await router.replace(location({ page: lastPage }));
        return;
      }
      result.value = response;
    } catch (cause) {
      if (current) error.value = cause as ApiError;
    }
  }, { immediate: true });
});
onUnmounted(() => clearTimeout(searchTimer));
</script>

<template>
  <NotFoundPage v-if="!validGuild || error?.status === 404" />
  <JournalFeed v-else aria-labelledby="guild-applications-heading">
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 id="guild-applications-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">
        Заявки и приглашения
      </h1>
      <GuildIdentityLink v-if="guild" :guild="guild" />
    </header>
    <HistoryRetentionNote kind="applications" />

    <Card v-if="error?.status === 403" class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
      <LockKeyhole class="size-6 text-muted-foreground" aria-hidden="true" />
      <p role="alert">У вас недостаточно прав для просмотра заявок в гильдию.</p>
      <Button as-child variant="outline">
        <RouterLink :to="{ name: 'guild-info', params: { id: guildId } }">К гильдии</RouterLink>
      </Button>
    </Card>
    <Card v-else class="min-w-0 overflow-hidden rounded-2xl shadow-none">
      <div role="group" aria-label="Тип записи" class="flex flex-wrap items-center gap-1 px-4 pt-4 sm:px-6">
        <Button
          v-for="option in kinds"
          :key="option.value"
          size="sm"
          :variant="kind === option.value ? 'default' : 'ghost'"
          class="h-9 rounded-full px-3"
          :aria-pressed="kind === option.value"
          @click="applyFilters({ kind: option.value })"
        >
          {{ option.label }}
        </Button>
      </div>
      <div class="application-filters grid items-end gap-3 border-b p-4 sm:px-6">
        <div class="name-filter grid min-w-0 gap-1.5">
          <Label for="application-search">Имя персонажа</Label>
          <div class="relative">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="application-search"
              :model-value="draft"
              type="search"
              maxlength="255"
              placeholder="Найти персонажа"
              class="h-11 bg-background pl-9"
              @update:model-value="updateSearch"
            />
          </div>
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="application-status">Статус</Label>
          <Select
            id="application-status"
            :model-value="status"
            :options="statuses"
            trigger-class="h-11 w-full bg-background"
            content-class="reading-theme"
            @update:model-value="applyFilters({ status: $event })"
          />
        </div>
        <Button
          variant="ghost"
          class="h-11 justify-self-start px-2"
          aria-label="Сбросить фильтры"
          title="Сбросить фильтры"
          :disabled="!hasFilters && !draft"
          @click="resetFilters"
        >
          <RotateCcw aria-hidden="true" />
          <span class="hidden sm:inline">Сбросить</span>
        </Button>
      </div>

      <div v-if="error" class="grid justify-items-center gap-3 px-5 py-12 text-center">
        <p role="alert">Не удалось загрузить заявки и приглашения.</p>
        <Button variant="outline" @click="retry++"><RefreshCw aria-hidden="true" /> Повторить</Button>
      </div>
      <div v-else-if="!result" role="status" class="divide-y">
        <span class="sr-only">Загрузка заявок и приглашений…</span>
        <div v-for="n in 3" :key="n" aria-hidden="true" class="flex items-center gap-4 px-4 py-5 sm:px-6">
          <Skeleton class="size-11 shrink-0 rounded-xl" />
          <div class="grid flex-1 gap-2">
            <Skeleton class="h-3 w-20" />
            <Skeleton class="h-4 w-2/5" />
          </div>
        </div>
      </div>
      <div v-else-if="!result.applications.length" class="grid justify-items-center gap-3 px-5 py-12 text-center">
        <span class="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Inbox class="size-6" aria-hidden="true" />
        </span>
        <p role="status" class="font-medium">{{ hasFilters ? 'По этим фильтрам ничего не найдено' : 'Заявок и приглашений пока нет' }}</p>
        <Button v-if="hasFilters" variant="outline" @click="resetFilters">Показать все записи</Button>
      </div>
      <template v-else>
        <ul aria-label="Заявки и приглашения гильдии" class="divide-y divide-border">
          <ApplicationListRow
            v-for="entry in result.applications"
            :key="entry.id"
            :application="entry"
            :timezone="auth.user?.timezone ?? undefined"
            guild-view
          />
        </ul>
        <footer class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3 text-sm text-muted-foreground sm:px-6">
          <span role="status">Записей <strong class="ml-1 font-semibold text-foreground tabular-nums">{{ result.meta.total }}</strong></span>
          <nav v-if="result.meta.last_page > 1" aria-label="Страницы заявок" class="flex items-center gap-2">
            <Button
              size="icon"
              variant="outline"
              aria-label="Предыдущая страница"
              :disabled="page <= 1 || draft.trim() !== name"
              @click="router.push(location({ page: page - 1 }))"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span class="tabular-nums">{{ page }} из {{ result.meta.last_page }}</span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Следующая страница"
              :disabled="page >= result.meta.last_page || draft.trim() !== name"
              @click="router.push(location({ page: page + 1 }))"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </nav>
        </footer>
      </template>
    </Card>
  </JournalFeed>
</template>

<style scoped>
.application-filters {
  grid-template-columns: minmax(0, 1fr) auto;
}

.name-filter {
  grid-column: 1 / -1;
}

@media (min-width: 40rem) {
  .application-filters {
    grid-template-columns: minmax(0, 1fr) minmax(12rem, 15rem) auto;
  }

  .name-filter {
    grid-column: auto;
  }
}
</style>
