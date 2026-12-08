import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { DateRange } from 'radix-vue';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import {
  guildActivityApi,
  type GuildActivityCategory,
  type GuildActivityLog,
} from '@/shared/api/guildActivityApi';

export const GUILD_ACTIVITY_CATEGORY_OPTIONS: {
  value: GuildActivityCategory;
  label: string;
}[] = [
  { value: 'auction', label: 'Аукцион' },
  { value: 'roulette', label: 'Рулетка' },
  { value: 'storage', label: 'Хранилище' },
  { value: 'members', label: 'Состав' },
  { value: 'access', label: 'Роли и права' },
  { value: 'guild', label: 'Информация' },
  { value: 'journal', label: 'Журнал' },
  { value: 'events', label: 'События' },
  { value: 'raids', label: 'Рейды' },
];

const CATEGORY_ALL = '__all__';

export function guildActivityCategoryLabel(category: GuildActivityCategory): string {
  return GUILD_ACTIVITY_CATEGORY_OPTIONS.find((option) => option.value === category)?.label
    ?? category;
}

export function useGuildActivityLog(guildId: number) {
  const guild = shallowRef<Guild | null>(null);
  const guildLoadFailed = ref(false);
  const logs = ref<GuildActivityLog[]>([]);
  const loading = ref(true);
  const unavailable = ref(!Number.isSafeInteger(guildId) || guildId <= 0);
  let requestVersion = 0;
  let requestedPage = 1;
  let filterTimer: ReturnType<typeof setTimeout> | undefined;
  const error = ref('');
  const currentPage = ref(1);
  const hasMorePages = ref(false);

  const searchFilter = ref('');
  const actorNameFilter = ref('');
  const dateRangeFilter = shallowRef<DateRange>({
    start: undefined,
    end: undefined,
  });
  const createdFromFilter = computed(
    () => dateRangeFilter.value.start?.toString() ?? '',
  );
  const createdToFilter = computed(
    () => dateRangeFilter.value.end?.toString() ?? '',
  );
  const categoryFilter = ref<string>(CATEGORY_ALL);

  const extraFilterCount = computed(() => [
    categoryFilter.value !== CATEGORY_ALL,
    Boolean(actorNameFilter.value.trim()),
    Boolean(createdFromFilter.value || createdToFilter.value),
  ].filter(Boolean).length);

  const hasActiveFilters = computed(() =>
    Boolean(searchFilter.value.trim() || extraFilterCount.value),
  );

  const categoryOptions = computed(() => [
    { value: CATEGORY_ALL, label: 'Все разделы' },
    ...GUILD_ACTIVITY_CATEGORY_OPTIONS,
  ]);

  function resetFilters() {
    searchFilter.value = '';
    actorNameFilter.value = '';
    dateRangeFilter.value = {
      start: undefined,
      end: undefined,
    };
    categoryFilter.value = CATEGORY_ALL;
  }

  async function loadPage(page = 1) {
    if (unavailable.value) return;
    clearTimeout(filterTimer);
    const version = ++requestVersion;
    requestedPage = page;
    loading.value = true;
    error.value = '';

    try {
      const result = await guildActivityApi.list(guildId, {
        page,
        search: searchFilter.value.trim() || undefined,
        actor_name: actorNameFilter.value.trim() || undefined,
        created_from: createdFromFilter.value || undefined,
        created_to: createdToFilter.value || undefined,
        category:
          categoryFilter.value === CATEGORY_ALL
            ? undefined
            : (categoryFilter.value as GuildActivityCategory),
      });
      if (version !== requestVersion) return;
      if (page > 1 && result.data.length === 0) {
        // Records may have expired between clicks. Try the last displayed page, then the first.
        await loadPage(currentPage.value < page ? currentPage.value : 1);
        return;
      }
      logs.value = result.data;
      currentPage.value = result.meta.current_page;
      hasMorePages.value = result.meta.has_more_pages;
    } catch (caught: unknown) {
      if (version !== requestVersion) return;
      logs.value = [];
      hasMorePages.value = false;
      const status = (caught as ApiError)?.status;
      if (status === 403 || status === 404) {
        unavailable.value = true;
        return;
      }
      error.value = caught instanceof Error
        ? caught.message
        : 'Не удалось загрузить историю гильдии.';
    } finally {
      if (version === requestVersion) loading.value = false;
    }
  }

  async function loadGuild() {
    guildLoadFailed.value = false;
    try {
      guild.value = await guildsApi.getGuild(guildId);
    } catch {
      guildLoadFailed.value = true;
    }
  }

  onMounted(() => {
    if (unavailable.value) return;
    void loadGuild();
    void loadPage();
  });

  onUnmounted(() => {
    clearTimeout(filterTimer);
    requestVersion++;
  });

  watch(
    [searchFilter, actorNameFilter, createdFromFilter, createdToFilter, categoryFilter],
    ([, , from, to, category], [, , previousFrom, previousTo, previousCategory]) => {
      clearTimeout(filterTimer);
      if (from !== previousFrom || to !== previousTo || category !== previousCategory) {
        void loadPage(1);
        return;
      }
      // Ignore an earlier response even while the new text is being debounced.
      requestVersion++;
      loading.value = true;
      filterTimer = setTimeout(() => void loadPage(1), 300);
    },
  );

  return {
    guild,
    guildLoadFailed,
    loadGuild,
    unavailable,
    retry: () => loadPage(requestedPage),
    logs,
    loading,
    error,
    currentPage,
    hasMorePages,
    extraFilterCount,
    searchFilter,
    actorNameFilter,
    dateRangeFilter,
    categoryFilter,
    categoryOptions,
    hasActiveFilters,
    resetFilters,
    loadPage,
  };
}
