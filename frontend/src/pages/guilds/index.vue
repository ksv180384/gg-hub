<script setup lang="ts">
import {
  Button,
  Card,
  Input,
  Label,
  MultiSelect,
  Select,
  Skeleton,
  Spinner,
  type SelectOption,
} from '@/shared/ui';
import { Check, Plus, Search, Shield, SlidersHorizontal } from '@lucide/vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildCard from './GuildCard.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import { useAuthStore } from '@/stores/auth';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { gamesApi, type Game, type Localization, type Server } from '@/shared/api/gamesApi';
import { ref, computed, onMounted, onBeforeUnmount, onServerPrefetch, useSSRContext, watch } from 'vue';
import { useSsrPageDataStore } from '@/stores/ssrPageData';
import { isHydrating } from '@/ssr/hydrationFlag';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { applyPageSeo, getSiteOrigin } from '@/shared/lib/usePageSeo';
import { buildGuildDirectorySeo, getGuildDirectoryCopy } from '@/seo/publicPageSeo';

const siteContext = useSiteContextStore();
const authStore = useAuthStore();
const route = useRoute();
const router = useRouter();

const siteOrigin = getSiteOrigin();
const directoryCopy = computed(() => getGuildDirectoryCopy(siteContext.game));
const isLegionDirectory = computed(() => siteContext.game?.slug === 'aion2');
const directoryPlural = computed(() => isLegionDirectory.value ? 'легионов' : 'гильдий');

const ALL_GAMES_VALUE = '__all__';
const ALL_RECRUITING_VALUE = '__all__';

// Фильтр
const filterName = ref('');
const filterGameId = ref(ALL_GAMES_VALUE);
const filterLocalizationIds = ref<number[]>([]);
const filterServerIds = ref<number[]>([]);
const filterRecruiting = ref(ALL_RECRUITING_VALUE);
const filterTagIds = ref<number[]>([]);

const pageData = useSsrPageDataStore();
const initialList = isHydrating() ? pageData.guildDirectory : null;
const allGuilds = ref<Guild[]>(initialList ?? []);
const loading = ref(initialList === null);
const refreshing = ref(false);
const error = ref<string | null>(null);

// Данные для фильтра: при субдомене игры — одна игра; без субдомена — список игр и выбранная игра с локалями/серверами
const games = ref<Game[]>([]);
const gameDetail = ref<Game | null>(null);
const loadingFilterOptions = ref(false);

const isGameSubdomain = computed(() => !!siteContext.game?.id);

/** Локализации для фильтра (из загруженной игры). */
const filterLocalizations = computed<Localization[]>(() => {
  const list = gameDetail.value?.localizations?.filter((l) => l.is_active !== false) ?? [];
  return list;
});

/** Серверы для выбранных локализаций (объединённый список). */
const filterServers = computed<Server[]>(() => {
  const locIds = new Set(filterLocalizationIds.value);
  if (locIds.size === 0) return [];
  const locs = filterLocalizations.value.filter((l) => locIds.has(l.id));
  const servers: Server[] = [];
  const seen = new Set<number>();
  for (const loc of locs) {
    for (const s of loc.servers ?? []) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        servers.push(s);
      }
    }
  }
  return servers.sort((a, b) => a.name.localeCompare(b.name));
});

const gameOptions = computed<SelectOption[]>(() => [
  { value: ALL_GAMES_VALUE, label: 'Все игры' },
  ...games.value.map((g) => ({ value: String(g.id), label: g.name })),
]);

onMounted(() => {
  watch(
    () => siteContext.game,
    (game, _, onCleanup) => {
      onCleanup(applyPageSeo(buildGuildDirectorySeo(game, siteOrigin)));
    },
    { immediate: true },
  );
});

const localizationMultiOptions = computed(() =>
  filterLocalizations.value.map((l) => ({ value: l.id, label: l.name }))
);
const serverMultiOptions = computed(() =>
  filterServers.value.map((s) => ({ value: s.id, label: s.name }))
);

const tagMultiOptions = computed<{ value: number; label: string }[]>(() => {
  const map = new Map<number, string>();
  for (const g of allGuilds.value) {
    for (const t of g.tags ?? []) {
      if (!map.has(t.id)) map.set(t.id, t.name);
    }
  }
  return [...map.entries()]
    .map(([id, name]) => ({ value: id, label: name }))
    .sort((a, b) => a.label.localeCompare(b.label));
});

const filtersOpen = ref(false);
const advancedFilterCount = computed(() => [
  !isGameSubdomain.value && filterGameId.value !== ALL_GAMES_VALUE,
  filterLocalizationIds.value.length > 0,
  filterServerIds.value.length > 0,
  filterTagIds.value.length > 0,
].filter(Boolean).length);

const hasFilters = computed(() =>
  Boolean(filterName.value.trim()) || filterRecruiting.value === '1' || advancedFilterCount.value > 0,
);

function onLocalizationsChange(value: (string | number)[]) {
  filterLocalizationIds.value = value.map(Number);
  const serverIdSet = new Set(filterServers.value.map((s) => s.id));
  filterServerIds.value = filterServerIds.value.filter((id) => serverIdSet.has(id));
}
function onServersChange(value: (string | number)[]) {
  filterServerIds.value = value.map(Number);
}
function onTagsChange(value: (string | number)[]) {
  filterTagIds.value = value.map(Number);
}

const visibleGuilds = computed<Guild[]>(() => {
  if (!filterTagIds.value.length) return allGuilds.value;
  const selected = new Set(filterTagIds.value);
  return allGuilds.value.filter((g) => (g.tags ?? []).some((t) => selected.has(t.id)));
});

/** Ключ sessionStorage: отдельно для каталога всех игр и для субдомена конкретной игры. */
function guildsFilterStorageKey(): string {
  const gid = siteContext.game?.id;
  if (gid) return `gg:guilds-list-filter:game:${gid}`;
  return 'gg:guilds-list-filter:global';
}

type StoredGuildsListFilter = {
  name: string;
  gameId: string;
  localizationIds: number[];
  serverIds: number[];
  recruiting: string;
  tagIds: number[];
};

function hasGuildsFilterInQuery(q: typeof route.query): boolean {
  if (typeof q.name === 'string' && q.name.trim() !== '') return true;
  if (!isGameSubdomain.value && typeof q.game_id === 'string' && q.game_id.trim() !== '') return true;
  const loc = q.localization_ids;
  if (Array.isArray(loc) && loc.length > 0) return true;
  if (typeof loc === 'string' && loc.trim() !== '') return true;
  const srv = q.server_ids;
  if (Array.isArray(srv) && srv.length > 0) return true;
  if (typeof srv === 'string' && srv.trim() !== '') return true;
  if (typeof q.is_recruiting === 'string' && q.is_recruiting.trim() !== '') return true;
  const tags = q.tag_ids;
  if (Array.isArray(tags) && tags.length > 0) return true;
  if (typeof tags === 'string' && tags.trim() !== '') return true;
  return false;
}

function persistGuildsFilterToSession() {
  const payload: StoredGuildsListFilter = {
    name: filterName.value,
    gameId: filterGameId.value,
    localizationIds: [...filterLocalizationIds.value],
    serverIds: [...filterServerIds.value],
    recruiting: filterRecruiting.value,
    tagIds: [...filterTagIds.value],
  };
  try {
    sessionStorage.setItem(guildsFilterStorageKey(), JSON.stringify(payload));
  } catch {
    // квота или недоступность sessionStorage
  }
}

function applyGuildsFilterFromSession() {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(guildsFilterStorageKey());
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredGuildsListFilter>;
    filterName.value = typeof parsed.name === 'string' ? parsed.name : '';
    if (!isGameSubdomain.value) {
      filterGameId.value =
        typeof parsed.gameId === 'string' && parsed.gameId !== '' ? parsed.gameId : ALL_GAMES_VALUE;
    }
    filterLocalizationIds.value = Array.isArray(parsed.localizationIds)
      ? parsed.localizationIds.map(Number).filter((id) => !Number.isNaN(id))
      : [];
    filterServerIds.value = Array.isArray(parsed.serverIds)
      ? parsed.serverIds.map(Number).filter((id) => !Number.isNaN(id))
      : [];
    filterRecruiting.value =
      typeof parsed.recruiting === 'string' && parsed.recruiting !== ''
        ? parsed.recruiting
        : ALL_RECRUITING_VALUE;
    filterTagIds.value = Array.isArray(parsed.tagIds)
      ? parsed.tagIds.map(Number).filter((id) => !Number.isNaN(id))
      : [];
  } catch {
    // невалидный JSON
  }
}

/** Сбросить все поля фильтра. */
function resetFilter() {
  filterName.value = '';
  filterGameId.value = ALL_GAMES_VALUE;
  filterLocalizationIds.value = [];
  filterServerIds.value = [];
  filterRecruiting.value = ALL_RECRUITING_VALUE;
  filterTagIds.value = [];
  try {
    sessionStorage.removeItem(guildsFilterStorageKey());
  } catch {
    // ignore
  }
}

/** Восстановить фильтр из query. */
function applyFilterFromQuery() {
  const q = route.query;
  if (typeof q.name === 'string') filterName.value = q.name;
  if (!isGameSubdomain.value) {
    if (typeof q.game_id === 'string' && q.game_id.trim() !== '') {
      filterGameId.value = q.game_id.trim();
    }
  }
  if (Array.isArray(q.localization_ids)) {
    filterLocalizationIds.value = q.localization_ids.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
  } else if (typeof q.localization_ids === 'string' && q.localization_ids.trim() !== '') {
    filterLocalizationIds.value = q.localization_ids
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => !Number.isNaN(id));
  }
  if (Array.isArray(q.server_ids)) {
    filterServerIds.value = q.server_ids.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
  } else if (typeof q.server_ids === 'string' && q.server_ids.trim() !== '') {
    filterServerIds.value = q.server_ids
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => !Number.isNaN(id));
  }

  if (typeof q.is_recruiting === 'string' && q.is_recruiting.trim() !== '') {
    filterRecruiting.value = q.is_recruiting.trim() === '1' ? '1' : ALL_RECRUITING_VALUE;
  }

  if (Array.isArray(q.tag_ids)) {
    filterTagIds.value = q.tag_ids.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
  } else if (typeof q.tag_ids === 'string' && q.tag_ids.trim() !== '') {
    filterTagIds.value = q.tag_ids
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => !Number.isNaN(id));
  }
}

/** Записать текущий фильтр в URL (replace). */
function syncFilterToQuery() {
  const query: Record<string, string> = {};
  if (filterName.value.trim()) query.name = filterName.value.trim();
  if (!isGameSubdomain.value) {
    if (filterGameId.value && filterGameId.value !== ALL_GAMES_VALUE) {
      query.game_id = filterGameId.value;
    }
  }
  if (filterLocalizationIds.value.length) {
    query.localization_ids = filterLocalizationIds.value.join(',');
  }
  if (filterServerIds.value.length) {
    query.server_ids = filterServerIds.value.join(',');
  }
  if (filterRecruiting.value === '1') {
    query.is_recruiting = '1';
  }
  if (filterTagIds.value.length) {
    query.tag_ids = filterTagIds.value.join(',');
  }
  router.replace({ query: Object.keys(query).length ? query : {} });
}

/** Загрузить данные для фильтра (игра с локалями и серверами). */
async function loadFilterOptions() {
  loadingFilterOptions.value = true;
  try {
    if (isGameSubdomain.value && siteContext.game?.id) {
      gameDetail.value = await gamesApi.getGame(siteContext.game.id);
      // Оставить только локализации/серверы, существующие в этой игре
      const locIds = new Set(filterLocalizations.value.map((l) => l.id));
      filterLocalizationIds.value = filterLocalizationIds.value.filter((id) => locIds.has(id));
      const serverIds = new Set(
        filterLocalizations.value.flatMap((l) => (l.servers ?? []).map((s) => s.id))
      );
      filterServerIds.value = filterServerIds.value.filter((id) => serverIds.has(id));
    } else {
      games.value = await gamesApi.getGames();
      const gameId =
        filterGameId.value && filterGameId.value !== ALL_GAMES_VALUE
          ? Number(filterGameId.value)
          : null;
      if (gameId) {
        gameDetail.value = await gamesApi.getGame(gameId);
        // Оставить только локализации/серверы, существующие в выбранной игре
        const locIds = new Set(filterLocalizations.value.map((l) => l.id));
        filterLocalizationIds.value = filterLocalizationIds.value.filter((id) => locIds.has(id));
        const serverIds = new Set(
          filterLocalizations.value.flatMap((l) => (l.servers ?? []).map((s) => s.id))
        );
        filterServerIds.value = filterServerIds.value.filter((id) => serverIds.has(id));
      } else {
        gameDetail.value = null;
      }
    }
  } catch {
    gameDetail.value = null;
  } finally {
    loadingFilterOptions.value = false;
  }
}

function guildRequestParams() {
  const params: {
    per_page: number;
    game_id?: number;
    name?: string;
    localization_ids?: number[];
    server_ids?: number[];
    is_recruiting?: boolean;
  } = { per_page: 50 };

  if (isGameSubdomain.value && siteContext.game?.id) {
    params.game_id = siteContext.game.id;
  } else if (
    filterGameId.value &&
    filterGameId.value !== ALL_GAMES_VALUE
  ) {
    params.game_id = Number(filterGameId.value);
  }
  if (filterName.value.trim()) params.name = filterName.value.trim();
  if (filterLocalizationIds.value.length) params.localization_ids = [...filterLocalizationIds.value];
  if (filterServerIds.value.length) params.server_ids = [...filterServerIds.value];
  if (filterRecruiting.value === '1') params.is_recruiting = true;
  return params;
}

let latestGuildsRequest = 0;

async function loadGuilds(showFullLoading = false) {
  const request = ++latestGuildsRequest;
  if (showFullLoading) {
    loading.value = true;
  } else {
    refreshing.value = true;
  }
  error.value = null;
  try {
    const { guilds: list } = await guildsApi.getGuilds(guildRequestParams());
    if (request === latestGuildsRequest) allGuilds.value = list;
  } catch (e: unknown) {
    if (request === latestGuildsRequest) {
      error.value = e instanceof Error ? e.message : 'Не удалось загрузить гильдии.';
    }
  } finally {
    if (request === latestGuildsRequest) {
      loading.value = false;
      refreshing.value = false;
    }
  }
}

const filterReady = ref(false);
/** Не сбрасывать локализации при первой установке game_id из URL или sessionStorage. */
const suppressGameIdWatch = ref(true);

const queryHasFilters = hasGuildsFilterInQuery(route.query);
if (queryHasFilters) {
  applyFilterFromQuery();
  filtersOpen.value = advancedFilterCount.value > 0;
}

const renderContext = import.meta.env.SSR ? useSSRContext<{ statusCode?: number }>() : undefined;
onServerPrefetch(async () => {
  await loadGuilds();
  pageData.guildDirectory = error.value ? null : allGuilds.value;
  if (error.value && renderContext) renderContext.statusCode = 503;
});

onMounted(async () => {
  const initialParams = JSON.stringify(guildRequestParams());
  if (!queryHasFilters) {
    applyGuildsFilterFromSession();
  }
  filtersOpen.value = advancedFilterCount.value > 0;
  await loadFilterOptions();
  filterReady.value = true;
  suppressGameIdWatch.value = false;
  persistGuildsFilterToSession();
  if (initialList === null || JSON.stringify(guildRequestParams()) !== initialParams) {
    await loadGuilds(initialList === null);
  }
});

let loadGuildsTimeout: ReturnType<typeof setTimeout> | null = null;
watch(
  [filterName, filterGameId, filterLocalizationIds, filterServerIds, filterRecruiting],
  () => {
    if (!filterReady.value) return;
    if (loadGuildsTimeout) clearTimeout(loadGuildsTimeout);
    loadGuildsTimeout = setTimeout(() => {
      syncFilterToQuery();
      persistGuildsFilterToSession();
      loadGuilds();
    }, 350);
  },
  { deep: true }
);

let tagsTimeout: ReturnType<typeof setTimeout> | null = null;
watch(
  filterTagIds,
  () => {
    if (!filterReady.value) return;
    if (tagsTimeout) clearTimeout(tagsTimeout);
    tagsTimeout = setTimeout(() => {
      syncFilterToQuery();
      persistGuildsFilterToSession();
    }, 150);
  },
  { deep: true }
);

onBeforeUnmount(() => {
  if (loadGuildsTimeout) clearTimeout(loadGuildsTimeout);
  if (tagsTimeout) clearTimeout(tagsTimeout);
});

watch(filterGameId, async (selectedGame, _, onCleanup) => {
  if (suppressGameIdWatch.value) return;
  filterLocalizationIds.value = [];
  filterServerIds.value = [];
  gameDetail.value = null;
  if (selectedGame === ALL_GAMES_VALUE || !selectedGame) return;

  let current = true;
  onCleanup(() => {
    current = false;
  });
  try {
    const game = await gamesApi.getGame(Number(selectedGame));
    if (current) gameDetail.value = game;
  } catch {
    // Фильтр по игре доступен и без списка серверов.
  }
});
</script>

<template>
  <JournalFeed aria-labelledby="guild-directory-title">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="grid max-w-prose gap-2">
        <h1 id="guild-directory-title" class="text-2xl font-semibold tracking-tight md:text-3xl">
          {{ directoryCopy.heading }}
        </h1>
        <p class="text-sm leading-relaxed text-muted-foreground">{{ directoryCopy.description }}</p>
      </div>
      <Button v-if="authStore.isAuthenticated || isLegionDirectory" as-child class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: authStore.isAuthenticated ? 'guilds-create' : 'register' }">
          <Plus aria-hidden="true" />
          {{ isLegionDirectory ? 'Разместить легион' : 'Создать гильдию' }}
        </RouterLink>
      </Button>
    </header>

    <Card role="search" :aria-label="`Поиск ${directoryPlural}`" class="min-w-0 rounded-2xl p-4 shadow-none sm:p-5">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative min-w-0 flex-[1_1_15rem]">
          <Label for="guild-search" class="sr-only">{{ isLegionDirectory ? 'Название легиона' : 'Название гильдии' }}</Label>
          <Search
            class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="guild-search"
            v-model="filterName"
            type="search"
            placeholder="Поиск по названию"
            class="h-11 rounded-lg pl-10"
          />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            class="h-11 rounded-lg aria-pressed:border-foreground aria-pressed:bg-muted"
            :aria-pressed="filterRecruiting === '1'"
            @click="filterRecruiting = filterRecruiting === '1' ? ALL_RECRUITING_VALUE : '1'"
          >
            <Check v-if="filterRecruiting === '1'" aria-hidden="true" />
            <span v-else class="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
            Открытый набор
          </Button>
          <Button
            variant="outline"
            class="h-11 rounded-lg aria-expanded:bg-muted"
            aria-controls="guild-filters"
            :aria-expanded="filtersOpen"
            @click="filtersOpen = !filtersOpen"
          >
            <SlidersHorizontal aria-hidden="true" />
            Фильтры
            <span v-if="advancedFilterCount" class="rounded-full bg-foreground px-1.5 text-xs text-background">
              {{ advancedFilterCount }}
            </span>
          </Button>
        </div>
      </div>

      <div
        v-show="filtersOpen"
        id="guild-filters"
        class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3 border-t pt-4"
      >
        <div v-if="!isGameSubdomain" class="grid min-w-0 gap-1.5">
          <Label for="guild-filter-game">Игра</Label>
          <Select
            id="guild-filter-game"
            v-model="filterGameId"
            :options="gameOptions"
            :disabled="loadingFilterOptions || !games.length"
            trigger-class="h-10"
            content-class="reading-theme"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="guild-filter-localization">Локализация</Label>
          <MultiSelect
            trigger-id="guild-filter-localization"
            :model-value="filterLocalizationIds"
            :options="localizationMultiOptions"
            placeholder="Все локализации"
            search-placeholder="Поиск локализации"
            empty-text="Нет локализаций"
            :disabled="loadingFilterOptions || !filterLocalizations.length"
            trigger-class="h-10"
            content-class="reading-theme"
            @update:model-value="onLocalizationsChange"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="guild-filter-server">Сервер</Label>
          <MultiSelect
            trigger-id="guild-filter-server"
            :model-value="filterServerIds"
            :options="serverMultiOptions"
            :placeholder="filterLocalizationIds.length ? 'Все серверы' : 'Выберите локализацию'"
            search-placeholder="Поиск сервера"
            empty-text="Нет серверов"
            :disabled="loadingFilterOptions || !filterServers.length"
            trigger-class="h-10"
            content-class="reading-theme"
            @update:model-value="onServersChange"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="guild-filter-tags">Теги</Label>
          <MultiSelect
            trigger-id="guild-filter-tags"
            :model-value="filterTagIds"
            :options="tagMultiOptions"
            placeholder="Все теги"
            search-placeholder="Поиск тега"
            empty-text="Нет тегов"
            :disabled="!tagMultiOptions.length && !filterTagIds.length"
            trigger-class="h-10"
            content-class="reading-theme"
            @update:model-value="onTagsChange"
          />
        </div>
      </div>
    </Card>

    <div class="grid min-w-0 gap-3">
      <div class="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" role="status" class="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <template v-if="loading || refreshing">
            <Spinner class="size-4" />
            Загрузка {{ directoryPlural }}…
          </template>
          <template v-else-if="!error">
            Показано {{ directoryPlural }} <strong class="text-foreground tabular-nums">{{ visibleGuilds.length }}</strong>
          </template>
        </p>
        <Button v-if="hasFilters" variant="ghost" size="sm" @click="resetFilter">Сбросить фильтры</Button>
      </div>

      <div v-if="loading" class="guild-grid" aria-hidden="true">
        <Card v-for="i in 2" :key="i" class="@container rounded-2xl shadow-none">
          <div class="flex items-center gap-3 p-3 @sm:gap-5 @sm:p-4">
            <Skeleton class="aspect-square w-[clamp(6rem,34%,10rem)] shrink-0 rounded-xl" />
            <div class="grid flex-1 gap-3">
              <Skeleton class="h-5 w-2/3" />
              <Skeleton class="h-12 w-full" />
            </div>
          </div>
          <div class="border-t px-3 py-3 @sm:px-4">
            <Skeleton class="h-8 w-28" />
          </div>
        </Card>
      </div>
      <Card v-else-if="error" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
        <p role="alert" class="text-sm text-destructive">{{ error }}</p>
        <Button variant="outline" @click="loadGuilds(true)">Повторить</Button>
      </Card>
      <div v-else-if="visibleGuilds.length" class="guild-grid" :aria-busy="refreshing">
        <GuildCard
          v-for="guild in visibleGuilds"
          :key="guild.id"
          :guild="guild"
          :show-game-name="!isGameSubdomain"
        />
      </div>
      <Card v-else class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
        <Shield class="size-8 text-muted-foreground" aria-hidden="true" />
        <p class="font-medium">
          {{ hasFilters ? `По этим фильтрам ${directoryPlural} не найдено.` : `В каталоге пока нет ${directoryPlural}.` }}
        </p>
      </Card>
    </div>
  </JournalFeed>
</template>

<style scoped>
.guild-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  align-items: start;
  gap: 1rem;
}
</style>
