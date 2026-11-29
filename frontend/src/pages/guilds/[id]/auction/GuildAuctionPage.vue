<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { DateRange } from 'radix-vue';
import { ArrowLeft, CheckCheck, ChevronLeft, ChevronRight, Coins, Gavel, History, Layers, Plus } from '@lucide/vue';
import { guildAuctionApi, type GuildAuctionContext, type GuildAuctionLot } from '@/shared/api/guildAuctionApi';
import type { ApiError } from '@/shared/api/errors';
import { useGuildAuctionsSocket } from '@/shared/lib/useGuildAuctionsSocket';
import { Button, Card, DateRangePicker, Label, Select, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import AuctionBidDialog from './AuctionBidDialog.vue';
import AuctionCreateDialog from './AuctionCreateDialog.vue';
import AuctionLotCard from './AuctionLotCard.vue';

const props = defineProps<{ guildId: number; history: boolean }>();
const context = ref<GuildAuctionContext | null>(null);
const activeLots = ref<GuildAuctionLot[]>([]);
const closedLots = ref<GuildAuctionLot[]>([]);
const loading = ref(true);
const error = ref('');
const forbidden = ref(false);
const historyLoading = ref(false);
const historyError = ref('');
const page = ref(1);
const lastPage = ref(1);
const total = ref(0);
const sort = ref<'asc' | 'desc'>('desc');
const range = shallowRef<DateRange>({ start: undefined, end: undefined });
const sortOptions = [
  { value: 'desc', label: 'Сначала новые' },
  { value: 'asc', label: 'Сначала старые' },
];
const expandedId = ref<number | null>(null);
const now = ref(Date.now());
const createOpen = ref(false);
const bidOpen = ref(false);
const bidId = ref<number | null>(null);
const bidLot = computed(() => activeLots.value.find(lot => lot.id === bidId.value) ?? null);
const closeOpen = ref(false);
const closing = ref(false);
const closeId = ref<number | null>(null);
const closeTarget = computed(() => activeLots.value.find(lot => lot.id === closeId.value));
const closeError = ref('');
const canAdd = computed(() => context.value?.my_permission_slugs?.includes('dobavliat-predmety-na-aukcion'));
const canClose = computed(() => !!context.value?.my_permission_slugs?.includes('zakryvat-aukcion'));
const emptyText = computed(() => {
  if (!props.history) return 'На аукционе пока нет активных лотов.';
  if (range.value.start || range.value.end) return 'За выбранный период закрытых лотов нет.';
  return 'История аукциона пока пуста.';
});
const displayed = computed(() => props.history ? closedLots.value : activeLots.value);
const stats = computed(() => [
  { label: 'Активных лотов', icon: Layers, value: activeLots.value.length },
  { label: 'Ставок', icon: Gavel, value: context.value?.auction_bids_count ?? 0 },
  { label: 'Закрыто', icon: CheckCheck, value: context.value?.closed_lots_count ?? 0 },
  { label: 'Мои ДКП', icon: Coins, value: context.value?.my_dkp_balance ?? 0 },
]);

let marketRequest = 0;
let historyRequest = 0;
let timer: number | undefined;

function accessDenied(cause: unknown) {
  const status = (cause as ApiError)?.status;
  if (status !== 403 && status !== 404) return false;
  forbidden.value = true;
  return true;
}

async function loadHistory(number: number) {
  if (!props.history || !context.value?.dkp_enabled) return;
  const request = ++historyRequest;
  page.value = number;
  historyLoading.value = true;
  historyError.value = '';
  try {
    const result = await guildAuctionApi.listClosedLots(props.guildId, {
      page: number,
      dateFrom: range.value.start?.toString(),
      dateTo: range.value.end?.toString(),
      sort: sort.value,
    });
    if (request !== historyRequest) return;
    closedLots.value = result.lots;
    page.value = result.currentPage;
    lastPage.value = result.lastPage;
    total.value = result.total;
  } catch (cause) {
    if (request !== historyRequest || accessDenied(cause)) return;
    historyError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить историю аукциона.';
  } finally {
    if (request === historyRequest) historyLoading.value = false;
  }
}

async function loadMarket(background = false) {
  const request = ++marketRequest;
  if (!background) {
    loading.value = true;
    error.value = '';
  }
  try {
    const next = await guildAuctionApi.getContext(props.guildId);
    if (request !== marketRequest) return;
    const lots = next.dkp_enabled ? await guildAuctionApi.listLots(props.guildId) : [];
    if (request !== marketRequest) return;
    context.value = next;
    activeLots.value = lots.filter(lot => lot.status === 'active');
    if (!bidLot.value) bidOpen.value = false;
    if (!closeTarget.value || !canClose.value) closeOpen.value = false;
    if (props.history && !historyLoading.value) await loadHistory(page.value);
  } catch (cause) {
    if (request !== marketRequest || accessDenied(cause)) return;
    if (!background) error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить аукцион.';
  } finally {
    if (request === marketRequest) loading.value = false;
  }
}

watch(() => props.history, history => {
  expandedId.value = null;
  createOpen.value = false;
  bidOpen.value = false;
  closeOpen.value = false;
  ++historyRequest;
  historyLoading.value = false;
  if (history && context.value?.dkp_enabled) void loadHistory(1);
});
watch([() => range.value.start?.toString(), () => range.value.end?.toString(), sort], () => {
  expandedId.value = null;
  void loadHistory(1);
});

function onCreated(lots: GuildAuctionLot[]) {
  ++marketRequest;
  const byId = new Map(activeLots.value.map(lot => [lot.id, lot]));
  for (const lot of lots) byId.set(lot.id, lot);
  activeLots.value = [...byId.values()].sort((a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at));
}

function onBid(lot: GuildAuctionLot) {
  ++marketRequest;
  const previous = activeLots.value.find(item => item.id === lot.id);
  if (!previous) return;
  if (context.value) {
    context.value.auction_bids_count += Math.max(0, lot.bids.length - previous.bids.length);
  }
  activeLots.value = activeLots.value.map(item => item.id === lot.id ? lot : item)
    .sort((a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at));
}

function openBid(lot: GuildAuctionLot) {
  bidId.value = lot.id;
  bidOpen.value = true;
}

function openClose(lot: GuildAuctionLot) {
  closeError.value = '';
  closeId.value = lot.id;
  closeOpen.value = true;
}

async function closeLot() {
  const lot = closeTarget.value;
  if (!lot || closing.value) return;
  closing.value = true;
  closeError.value = '';
  try {
    await guildAuctionApi.close(props.guildId, lot.id);
    if (context.value && activeLots.value.some(item => item.id === lot.id)) {
      context.value.closed_lots_count++;
    }
    activeLots.value = activeLots.value.filter(item => item.id !== lot.id);
    closeOpen.value = false;
    closeId.value = null;
    void loadMarket(true);
  } catch (cause) {
    closeError.value = cause instanceof Error ? cause.message : 'Не удалось закрыть лот.';
  } finally {
    closing.value = false;
  }
}

onMounted(() => {
  void loadMarket();
  timer = window.setInterval(() => {
    const previous = now.value;
    now.value = Date.now();
    const expired = activeLots.value.some(lot => {
      const end = Date.parse(lot.ends_at);
      return end > previous && end <= now.value;
    });
    if (expired && !loading.value) void loadMarket(true);
  }, 1000);
});
onUnmounted(() => {
  window.clearInterval(timer);
  ++marketRequest;
  ++historyRequest;
});
useGuildAuctionsSocket({
  guildIds: computed(() => [props.guildId]),
  onChanged: event => {
    if (event.guildId === props.guildId && !loading.value && !forbidden.value) void loadMarket(true);
  },
});
</script>

<template>
  <NotFoundPage v-if="forbidden" />
  <JournalFeed v-else aria-labelledby="auction-title">
    <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <h1 id="auction-title" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        {{ history ? 'История аукциона' : 'Аукцион' }}
      </h1>
      <RouterLink
        :to="{ name: history ? 'guild-auction' : 'guild-auction-history', params: { id: guildId } }"
        class="reading-link inline-flex min-h-10 items-center gap-2 rounded text-sm"
      >
        <component :is="history ? ArrowLeft : History" class="size-4" aria-hidden="true" />
        {{ history ? 'К аукциону' : 'История аукциона' }}
      </RouterLink>
    </header>
    <HistoryRetentionNote kind="auction" />

    <Card v-if="loading" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none">
      <span class="sr-only">Загрузка аукциона…</span>
      <Skeleton class="h-10 w-full rounded-xl" />
      <Skeleton class="h-6 w-1/3" />
      <Skeleton class="h-24 w-full rounded-xl" />
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
      <p role="alert">{{ error }}</p>
      <Button size="sm" variant="outline" @click="loadMarket()">Повторить</Button>
    </Card>
    <Card v-else-if="!context?.dkp_enabled" role="status" class="rounded-2xl p-5 text-sm text-muted-foreground shadow-none">
      Система ДКП отключена в этой гильдии.
    </Card>
    <template v-else>
      <Card class="rounded-2xl shadow-none">
        <dl aria-label="Сводка аукциона" class="auction-stats grid gap-4 p-4 sm:p-6">
          <div v-for="stat in stats" :key="stat.label" class="min-w-0">
            <dt class="flex items-center gap-2 text-xs text-muted-foreground">
              <component :is="stat.icon" class="size-4 shrink-0" aria-hidden="true" />
              {{ stat.label }}
            </dt>
            <dd class="mt-2 text-xl leading-none font-semibold tracking-tight tabular-nums sm:text-2xl">
              {{ stat.value.toLocaleString('ru-RU') }}
            </dd>
          </div>
        </dl>
      </Card>

      <section aria-labelledby="auction-lots" class="grid min-w-0 gap-4">
        <div class="grid gap-1">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="auction-lots" class="text-xl font-semibold tracking-tight">
              {{ history ? 'Закрытые лоты' : 'Активные лоты' }}
            </h2>
            <Button v-if="!history && canAdd" size="sm" class="min-h-9" @click="createOpen = true">
              <Plus aria-hidden="true" />
              Добавить лот
            </Button>
          </div>
          <p v-if="!history" class="text-sm text-muted-foreground">
            Ставка в последнюю минуту продлевает торги на 10 минут.
          </p>
        </div>
        <Card v-if="history" class="grid min-w-0 gap-3 rounded-2xl p-4 shadow-none sm:grid-cols-2">
          <div role="group" aria-label="Период закрытия" class="grid min-w-0 gap-1.5">
            <span class="text-sm font-medium">Период закрытия</span>
            <DateRangePicker v-model="range" content-class="reading-theme" />
          </div>
          <div class="grid min-w-0 gap-1.5">
            <Label for="auction-sort">По дате закрытия</Label>
            <Select id="auction-sort" v-model="sort" :options="sortOptions" content-class="reading-theme" />
          </div>
        </Card>

        <Card v-if="history && historyLoading" role="status" class="rounded-2xl p-5 text-sm shadow-none">Загрузка истории…</Card>
        <Card v-else-if="history && historyError" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
          <p role="alert">{{ historyError }}</p>
          <Button variant="outline" size="sm" @click="loadHistory(page)">Повторить</Button>
        </Card>
        <Card v-else-if="!displayed.length" class="grid justify-items-center gap-3 rounded-2xl px-5 py-10 text-center shadow-none">
          <Gavel class="size-6 text-muted-foreground" aria-hidden="true" />
          <p role="status" class="text-sm text-muted-foreground">
            {{ emptyText }}
          </p>
        </Card>
        <template v-else>
          <AuctionLotCard
            v-for="lot in displayed"
            :key="lot.id"
            :guild-id="guildId"
            :lot="lot"
            :now="now"
            :expanded="expandedId === lot.id"
            :can-close="canClose"
            @toggle="expandedId = expandedId === lot.id ? null : lot.id"
            @bid="openBid(lot)"
            @close="openClose(lot)"
          />
          <nav v-if="history && lastPage > 1" aria-label="Страницы истории аукциона" class="flex flex-wrap items-center justify-between gap-2">
            <span role="status" class="text-sm text-muted-foreground">Страница {{ page }} из {{ lastPage }} · Всего {{ total }}</span>
            <div class="flex gap-2">
              <Button variant="outline" size="icon" aria-label="Предыдущая страница" :disabled="page <= 1" @click="loadHistory(page - 1)">
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button variant="outline" size="icon" aria-label="Следующая страница" :disabled="page >= lastPage" @click="loadHistory(page + 1)">
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </nav>
        </template>
      </section>
      <AuctionCreateDialog v-if="canAdd && !history" v-model:open="createOpen" :guild-id="guildId" @created="onCreated" />
      <AuctionBidDialog v-model:open="bidOpen" :guild-id="guildId" :lot="bidLot" :context="context" @placed="onBid" />
      <ConfirmDialog
        v-model:open="closeOpen"
        class="reading-theme"
        title="Закрыть лот?"
        confirm-label="Закрыть"
        :loading="closing"
        @confirm="closeLot"
      >
        <template #description>
          <p v-if="closeTarget" class="wrap-anywhere">
            {{ closeTarget.item?.name || 'Лот #' + closeTarget.id }}.
            {{ closeTarget.current_bid_amount == null ? 'Ставок нет. Лот будет закрыт без победителя.' : 'Победитель получит предмет, а сумма ставки будет списана из его ДКП.' }}
          </p>
          <p v-if="closeError" role="alert" class="mt-2 text-destructive">{{ closeError }}</p>
        </template>
      </ConfirmDialog>
    </template>
  </JournalFeed>
</template>

<style scoped>
.auction-stats {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
}
</style>
