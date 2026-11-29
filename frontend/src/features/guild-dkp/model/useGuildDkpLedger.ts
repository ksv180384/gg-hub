import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { DateRange } from 'radix-vue';
import { guildDkpApi, type GuildDkpLedgerEntry, type GuildDkpLedgerSource } from '@/shared/api/guildDkpApi';
import type { ApiError } from '@/shared/api/errors';
import { guildBankApi } from '@/shared/api/guildBankApi';
import {
  eventHistoryTitlesApi,
  type EventHistoryTitleDto,
} from '@/shared/api/eventHistoryTitlesApi';

export function formatLedgerDescription(entry: GuildDkpLedgerEntry): string {
  return entry.event_history?.title?.trim()
    || entry.guild_bank_item?.name?.trim()
    || entry.reason?.trim()
    || formatLedgerSourceLabel(entry.source);
}

const EVENT_TITLE_FILTER_ALL = '__all__';
const SOURCE_FILTER_ALL = '__all__';

const LEDGER_SOURCE_FILTER_OPTIONS: { value: GuildDkpLedgerSource; label: string }[] = [
  { value: 'event', label: 'Событие' },
  { value: 'auction', label: 'Аукцион' },
  { value: 'shadow_transfer', label: 'Перенос ДКП при привязке' },
  { value: 'historical_event', label: 'Первоначальное начисление за событие' },
  { value: 'historical_event_correction', label: 'Пересчёт после привязки' },
  { value: 'manual', label: 'Ручная корректировка' },
  { value: 'bank_grant', label: 'Выдача из банка' },
  { value: 'bank_grant_revoke', label: 'Отмена выдачи' },
];

export function formatLedgerSourceLabel(source: GuildDkpLedgerSource): string {
  return LEDGER_SOURCE_FILTER_OPTIONS.find((option) => option.value === source)?.label ?? source;
}

export function useGuildDkpLedger() {
  const route = useRoute();
  const router = useRouter();
  const recipient = computed(() => {
    for (const key of ['user_id', 'shadow_character_id'] as const) {
      const value = route.query[key];
      if (typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))) {
        return { key, id: Number(value) };
      }
    }
    return null;
  });
  const recipientLabel = computed(() => {
    if (!recipient.value) return '';
    const name = route.query.member_name;
    if (typeof name === 'string' && name.trim()) return name.trim();
    return recipient.value.key === 'user_id'
      ? `Пользователь #${recipient.value.id}`
      : `Персонаж #${recipient.value.id}`;
  });

  function clearRecipient() {
    if (!recipient.value) return;
    const query = { ...route.query };
    delete query.user_id;
    delete query.shadow_character_id;
    delete query.member_name;
    return router.replace({ query });
  }

  const guildId = computed(() => Number(route.params.id));

  const loading = ref(true);
  const filtersLoading = ref(false);
  const loadMoreError = ref('');
  const error = ref('');
  const entries = ref<GuildDkpLedgerEntry[]>([]);
  const ledgerPage = ref(1);
  const ledgerLastPage = ref(1);
  const ledgerTotal = ref(0);
  const ledgerLoadingMore = ref(false);
  const dkpEnabled = ref(false);
  const eventTitles = ref<EventHistoryTitleDto[]>([]);

  const LEDGER_PER_PAGE = 50;

  const userNameFilter = ref('');
  const dateRange = shallowRef<DateRange>({ start: undefined, end: undefined });
  const occurredFromFilter = computed(() => dateRange.value.start?.toString());
  const occurredToFilter = computed(() => dateRange.value.end?.toString());
  const eventTitleFilter = ref<string>(EVENT_TITLE_FILTER_ALL);
  const sourceFilter = ref<string>(SOURCE_FILTER_ALL);

  const eventTitleSelectOptions = computed(() =>
    [...eventTitles.value]
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
      .map((title) => ({ value: String(title.id), label: title.name })),
  );

  const ledgerSourceSelectOptions = computed(() => LEDGER_SOURCE_FILTER_OPTIONS);

  const advancedFilterCount = computed(() => [
    occurredFromFilter.value || occurredToFilter.value,
    eventTitleFilter.value !== EVENT_TITLE_FILTER_ALL,
    sourceFilter.value !== SOURCE_FILTER_ALL,
  ].filter(Boolean).length);

  const hasActiveFilters = computed(() => Boolean(
    recipient.value || userNameFilter.value.trim() || advancedFilterCount.value,
  ));

  const canLoadMoreLedger = computed(
    () => ledgerPage.value < ledgerLastPage.value && !loading.value && !filtersLoading.value,
  );

  function resetLocalFilters() {
    userNameFilter.value = '';
    dateRange.value = { start: undefined, end: undefined };
    eventTitleFilter.value = EVENT_TITLE_FILTER_ALL;
    sourceFilter.value = SOURCE_FILTER_ALL;
  }

  function resetLedgerFilters() {
    resetLocalFilters();
    void clearRecipient();
  }

  async function loadEventTitles() {
    try {
      eventTitles.value = await eventHistoryTitlesApi.list({ limit: 0 });
    } catch {
      eventTitles.value = [];
    }
  }

  function buildLedgerParams(page: number) {
    const eventHistoryTitleId =
      eventTitleFilter.value !== EVENT_TITLE_FILTER_ALL
        ? Number(eventTitleFilter.value)
        : undefined;

    const source =
      sourceFilter.value !== SOURCE_FILTER_ALL
        ? (sourceFilter.value as GuildDkpLedgerSource)
        : undefined;

    return {
      ...(recipient.value ? { [recipient.value.key]: recipient.value.id } : {}),
      page,
      per_page: LEDGER_PER_PAGE,
      occurred_from: occurredFromFilter.value || undefined,
      occurred_to: occurredToFilter.value || undefined,
      user_name: userNameFilter.value.trim() || undefined,
      ...(eventHistoryTitleId != null && Number.isFinite(eventHistoryTitleId)
        ? { event_history_title_id: eventHistoryTitleId }
        : {}),
      ...(source ? { source } : {}),
    };
  }

  let revision = 0;
  let filtersTimer: ReturnType<typeof setTimeout> | undefined;

  async function loadPage(mode: 'initial' | 'filters' = 'initial') {
    if (!guildId.value) return;

    clearTimeout(filtersTimer);
    const current = ++revision;
    const isInitial = mode === 'initial';
    loading.value = isInitial;
    filtersLoading.value = !isInitial;
    ledgerLoadingMore.value = false;
    entries.value = [];
    ledgerPage.value = 1;
    ledgerLastPage.value = 1;
    ledgerTotal.value = 0;
    error.value = '';
    loadMoreError.value = '';
    if (isInitial) {
      dkpEnabled.value = false;
    }

    try {
      if (isInitial) {
        const context = await guildBankApi.getPageContext(guildId.value);
        if (current !== revision) return;
        dkpEnabled.value = context.dkp_enabled ?? false;
      }
      if (!dkpEnabled.value) return;

      const result = await guildDkpApi.listLedger(guildId.value, buildLedgerParams(1));
      if (current !== revision) return;
      entries.value = result.data;
      ledgerPage.value = result.meta.current_page;
      ledgerLastPage.value = result.meta.last_page;
      ledgerTotal.value = result.meta.total;
    } catch (e: unknown) {
      if (current !== revision) return;
      entries.value = [];
      const status = (e as ApiError)?.status;
      if (status === 403 || status === 404) {
        dkpEnabled.value = false;
        error.value = 'История ДКП этой гильдии недоступна.';
        return;
      }
      error.value = e instanceof Error ? e.message : 'Не удалось загрузить историю ДКП.';
    } finally {
      if (current === revision) {
        loading.value = false;
        filtersLoading.value = false;
      }
    }
  }

  async function loadMoreLedger() {
    if (!guildId.value || !dkpEnabled.value || !canLoadMoreLedger.value || ledgerLoadingMore.value) {
      return;
    }

    const current = revision;
    ledgerLoadingMore.value = true;
    loadMoreError.value = '';
    try {
      const nextPage = ledgerPage.value + 1;
      const result = await guildDkpApi.listLedger(guildId.value, buildLedgerParams(nextPage));
      if (current !== revision) return;
      entries.value = [...entries.value, ...result.data];
      ledgerPage.value = result.meta.current_page;
      ledgerLastPage.value = result.meta.last_page;
      ledgerTotal.value = result.meta.total;
    } catch (e: unknown) {
      if (current !== revision) return;
      const status = (e as ApiError)?.status;
      if (status === 403 || status === 404) {
        entries.value = [];
        dkpEnabled.value = false;
        error.value = 'История ДКП этой гильдии недоступна.';
      } else {
        loadMoreError.value = e instanceof Error ? e.message : 'Не удалось загрузить следующую страницу.';
      }
    } finally {
      if (current === revision) ledgerLoadingMore.value = false;
    }
  }

  function scheduleReloadWithFilters() {
    clearTimeout(filtersTimer);
    ++revision;
    filtersLoading.value = true;
    ledgerLoadingMore.value = false;
    filtersTimer = setTimeout(() => {
      void loadPage('filters');
    }, 300);
  }

  onMounted(() => {
    void loadEventTitles();
    void loadPage('initial');
  });

  watch(guildId, () => {
    resetLocalFilters();
    void loadPage('initial');
  });

  watch([recipient, occurredFromFilter, occurredToFilter, eventTitleFilter, sourceFilter], () => {
    if (!dkpEnabled.value) return;
    void loadPage('filters');
  });

  watch(userNameFilter, () => {
    if (!dkpEnabled.value) return;
    scheduleReloadWithFilters();
  });

  onBeforeUnmount(() => {
    revision++;
    clearTimeout(filtersTimer);
  });

  return {
    recipientLabel,
    clearRecipient,
    guildId,
    loading,
    filtersLoading,
    loadMoreError,
    error,
    entries,
    dkpEnabled,
    userNameFilter,
    dateRange,
    eventTitleFilter,
    sourceFilter,
    ledgerSourceSelectOptions,
    sourceFilterAll: SOURCE_FILTER_ALL,
    eventTitleSelectOptions,
    eventTitleFilterAll: EVENT_TITLE_FILTER_ALL,
    advancedFilterCount,
    hasActiveFilters,
    resetLedgerFilters,
    loadPage,
    loadMoreLedger,
    canLoadMoreLedger,
    ledgerLoadingMore,
    ledgerTotal,
  };
}
