<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ArrowLeft, History, PackageCheck } from '@lucide/vue';
import { formatBankDateTime } from '@/features/guild-bank';
import type { ApiError } from '@/shared/api/errors';
import { guildAuctionApi, type GuildAuctionContext, type GuildAuctionLot } from '@/shared/api/guildAuctionApi';
import { useGuildAuctionsSocket } from '@/shared/lib/useGuildAuctionsSocket';
import { Button, Card, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import AuctionBidDialog from './AuctionBidDialog.vue';
import AuctionBidHistory from './AuctionBidHistory.vue';
import AuctionLotSummary from './AuctionLotSummary.vue';

const props = defineProps<{
  guildId: number;
  lotId: number;
}>();
const lot = ref<GuildAuctionLot | null>(null);
const context = ref<GuildAuctionContext | null>(null);
const loading = ref(true);
const unavailable = ref(false);
const error = ref('');
const bidOpen = ref(false);
const closeOpen = ref(false);
const closing = ref(false);
const closeError = ref('');
const now = ref(Date.now());
const archived = computed(() => !!lot.value && lot.value.status !== 'active');
const canClose = computed(() => !!context.value?.my_permission_slugs?.includes('zakryvat-aukcion'));
const actors = computed(() => {
  const record = lot.value;
  if (!record) return [];
  const entries = [{
    label: 'Выставил',
    id: record.created_by_character_id,
    name: record.created_by_character_name || record.created_by_user_name || 'Не указан',
  }];
  if (archived.value) {
    entries.push({
      label: record.status === 'cancelled' ? 'Отменил' : 'Закрыл',
      id: record.closed_by_character_id,
      name: record.closed_by_character_name || record.closed_by_user_name || (record.closed_by_user_id ? 'Не указан' : 'Автоматически'),
    });
  }
  return entries;
});

let requestId = 0;
let timer: number | undefined;

function showLot(next: GuildAuctionLot) {
  lot.value = next;
  if (next.status !== 'active') {
    bidOpen.value = false;
    closeOpen.value = false;
  }
}

async function loadLot() {
  const request = ++requestId;
  loading.value = !lot.value;
  error.value = '';
  try {
    const [details, permissions] = await Promise.all([
      guildAuctionApi.getLot(props.guildId, props.lotId),
      guildAuctionApi.getContext(props.guildId),
    ]);
    if (request !== requestId) return;
    if (!permissions.dkp_enabled || !details) {
      unavailable.value = true;
      return;
    }
    context.value = permissions;
    if (!canClose.value) closeOpen.value = false;
    showLot(details);
  } catch (cause) {
    if (request !== requestId) return;
    const status = (cause as ApiError)?.status;
    if (status === 403 || status === 404) {
      unavailable.value = true;
      return;
    }
    error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить лот.';
  } finally {
    if (request === requestId) loading.value = false;
  }
}

function onMutation(next: GuildAuctionLot) {
  ++requestId;
  error.value = '';
  showLot(next);
}

function openCloseDialog() {
  closeError.value = '';
  closeOpen.value = true;
}

async function confirmClose() {
  if (!lot.value || archived.value || !canClose.value || closing.value) return;
  closing.value = true;
  closeError.value = '';
  try {
    onMutation(await guildAuctionApi.close(props.guildId, props.lotId));
  } catch (cause) {
    closeError.value = cause instanceof Error ? cause.message : 'Не удалось закрыть лот.';
  } finally {
    closing.value = false;
  }
}

onMounted(() => {
  if (![props.guildId, props.lotId].every(id => Number.isSafeInteger(id) && id > 0)) {
    unavailable.value = true;
    return;
  }
  void loadLot();
  timer = window.setInterval(() => {
    const previous = now.value;
    now.value = Date.now();
    if (lot.value?.status !== 'active' || unavailable.value) return;
    const end = Date.parse(lot.value.ends_at);
    if (previous < end && now.value >= end) {
      bidOpen.value = false;
      void loadLot();
    }
  }, 1000);
});

onUnmounted(() => {
  window.clearInterval(timer);
  ++requestId;
});

useGuildAuctionsSocket({
  guildIds: computed(() => context.value && !unavailable.value ? [props.guildId] : []),
  onChanged: event => {
    if (event.guildId === props.guildId && event.lotId === props.lotId) void loadLot();
  },
});
</script>

<template>
  <NotFoundPage v-if="unavailable" />
  <JournalFeed v-else aria-label="Лот аукциона">
    <RouterLink
      :to="{ name: archived ? 'guild-auction-history' : 'guild-auction', params: { id: guildId } }"
      class="reading-link inline-flex min-h-8 w-fit items-center gap-2 rounded text-sm"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      {{ archived ? 'К истории аукциона' : 'К аукциону' }}
    </RouterLink>
    <HistoryRetentionNote kind="auction" />

    <Card v-if="loading" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none">
      <span class="sr-only">Загрузка лота…</span>
      <Skeleton class="h-6 w-28" />
      <Skeleton class="h-9 w-2/3" />
      <Skeleton class="h-16 w-full" />
    </Card>
    <Card v-if="error" class="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 shadow-none">
      <p role="alert" class="text-sm">{{ error }}</p>
      <Button variant="outline" size="sm" @click="loadLot">Повторить</Button>
    </Card>

    <template v-if="lot && context">
      <AuctionLotSummary
        :lot="lot"
        :guild-id="guildId"
        :now="now"
        :can-close="canClose"
        @bid="bidOpen = true"
        @close="openCloseDialog"
      />

      <div class="lot-records grid min-w-0 items-start gap-4" :class="{ 'has-grant': lot.grant }">
        <Card v-if="lot.grant" class="lot-grant rounded-2xl p-4 shadow-none sm:p-5">
          <section aria-labelledby="lot-grant">
            <h2 id="lot-grant" class="flex items-center gap-2 text-base font-semibold tracking-tight">
              <PackageCheck class="size-4 text-muted-foreground" aria-hidden="true" />
              Выдача из хранилища
            </h2>
            <p class="mt-3 font-medium wrap-anywhere">
              <RouterLink
                v-if="lot.grant.received_by_character_id"
                :to="{ name: 'guild-roster-member', params: { id: guildId, characterId: lot.grant.received_by_character_id } }"
                class="reading-link"
              >
                {{ lot.grant.received_by_character_name || 'Персонаж #' + lot.grant.received_by_character_id }}
              </RouterLink>
              <template v-else>{{ lot.grant.received_by_character_name || 'Персонаж не указан' }}</template>
            </p>
            <p class="mt-1 text-sm tabular-nums">
              {{ lot.grant.quantity.toLocaleString('ru-RU') }} шт.
              <template v-if="lot.grant.dkp_charged != null"> · Списано {{ lot.grant.dkp_charged.toLocaleString('ru-RU') }} ДКП</template>
            </p>
            <p class="mt-2 text-xs text-muted-foreground">
              Выдача #{{ lot.grant.id }}
              <time v-if="lot.grant.granted_at" :datetime="lot.grant.granted_at"> · {{ formatBankDateTime(lot.grant.granted_at) }}</time>
            </p>
          </section>
        </Card>

        <Card class="lot-history min-w-0 overflow-hidden rounded-2xl shadow-none">
          <section aria-labelledby="lot-bids">
            <header class="flex items-center gap-2.5 border-b px-4 py-3.5 sm:px-5">
              <History class="size-4 text-muted-foreground" aria-hidden="true" />
              <h2 id="lot-bids" class="text-lg font-semibold tracking-tight">История ставок</h2>
              <span class="ml-auto rounded-full bg-muted px-2.5 py-0.5 text-sm font-medium tabular-nums">
                {{ lot.bids?.length ?? 0 }}
              </span>
            </header>
            <AuctionBidHistory :guild-id="guildId" :bids="lot.bids ?? []" :initial-count="10" />
          </section>
        </Card>

        <Card class="lot-info rounded-2xl p-4 shadow-none sm:p-5">
          <section aria-labelledby="lot-details">
            <h2 id="lot-details" class="text-base font-semibold tracking-tight">Сведения о лоте</h2>
            <dl class="lot-details mt-3 grid gap-2 text-sm">
              <div>
                <dt>Цена в хранилище</dt>
                <dd>{{ lot.item?.dkp_cost == null ? 'Не указана' : lot.item.dkp_cost.toLocaleString('ru-RU') + ' ДКП' }}</dd>
              </div>
              <div v-if="lot.created_at">
                <dt>Выставлен</dt>
                <dd><time :datetime="lot.created_at">{{ formatBankDateTime(lot.created_at) }}</time></dd>
              </div>
              <div v-for="actor in actors" :key="actor.label">
                <dt>{{ actor.label }}</dt>
                <dd>
                  <RouterLink
                    v-if="actor.id"
                    :to="{ name: 'guild-roster-member', params: { id: guildId, characterId: actor.id } }"
                    class="reading-link"
                  >
                    {{ actor.name }}
                  </RouterLink>
                  <template v-else>{{ actor.name }}</template>
                </dd>
              </div>
            </dl>
          </section>
        </Card>
      </div>

      <AuctionBidDialog
        v-if="!archived"
        v-model:open="bidOpen"
        :guild-id="guildId"
        :lot="lot"
        :context="context"
        @placed="onMutation"
      />
      <ConfirmDialog
        v-if="canClose && !archived"
        v-model:open="closeOpen"
        class="reading-theme"
        title="Закрыть лот?"
        confirm-label="Закрыть"
        :loading="closing"
        @confirm="confirmClose"
      >
        <template #description>
          <span v-if="lot.current_bid_amount == null">Ставок нет. Лот будет закрыт без победителя.</span>
          <span v-else>Победитель получит предмет, а сумма ставки будет списана из его ДКП.</span>
          <span v-if="closeError" role="alert" class="mt-2 block text-destructive">{{ closeError }}</span>
        </template>
      </ConfirmDialog>
    </template>
  </JournalFeed>
</template>

<style scoped>
@media (min-width: 64rem) {
  .lot-records {
    grid-template-columns: minmax(0, 1.75fr) minmax(15rem, 1fr);
    grid-template-areas: "history info";
  }

  .lot-records.has-grant {
    grid-template-areas:
      "history grant"
      "history info";
    grid-template-rows: auto 1fr;
  }

  .lot-grant {
    grid-area: grant;
  }

  .lot-history {
    grid-area: history;
  }

  .lot-info {
    grid-area: info;
  }
}

.lot-details > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 0.75rem;
}

.lot-details dt {
  color: var(--muted-foreground);
}

.lot-details dd {
  font-weight: 500;
  overflow-wrap: anywhere;
}
</style>
