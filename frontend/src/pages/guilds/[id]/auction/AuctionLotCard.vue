<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight, ChevronDown, Clock3, Gavel, LockKeyhole } from '@lucide/vue';
import { formatBankDateTime } from '@/features/guild-bank';
import type { GuildAuctionLot } from '@/shared/api/guildAuctionApi';
import { Button, Card } from '@/shared/ui';
import BankItemTier from '@/widgets/guild-bank/ui/BankItemTier.vue';

import AuctionBidHistory from './AuctionBidHistory.vue';
import { auctionSecondsLeft, formatAuctionCountdown } from './auctionCountdown';

const props = defineProps<{
  guildId: number;
  lot: GuildAuctionLot;
  now: number;
  expanded: boolean;
  canClose: boolean;
}>();
const emit = defineEmits<{
  toggle: [];
  bid: [];
  close: [];
}>();

const title = computed(() => props.lot.item?.name || `Лот #${props.lot.id}`);
const active = computed(() => props.lot.status === 'active');
const remaining = computed(() => auctionSecondsLeft(props.lot.ends_at, props.now));
const countdown = computed(() => formatAuctionCountdown(remaining.value));
const bidder = computed(() => {
  if (props.lot.status === 'cancelled') return null;
  return props.lot.current_bid_character_name || props.lot.winner_user_name || props.lot.current_bid_user_name;
});
</script>

<template>
  <Card class="auction-lot min-w-0 overflow-hidden rounded-2xl shadow-none">
    <article :aria-labelledby="'auction-lot-' + lot.id">
      <div
        class="lot-overview bank-item-surface"
        :style="{ '--tier-color': lot.item?.tier?.color ?? 'var(--muted)' }"
      >
        <header class="lot-title grid min-w-0 gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <BankItemTier :tier="lot.item?.tier ?? null" />
            <span class="text-xs text-muted-foreground">{{ (lot.quantity ?? 1).toLocaleString('ru-RU') }} шт.</span>
          </div>
          <h3 :id="'auction-lot-' + lot.id" class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">
            <RouterLink
              :to="{ name: 'guild-auction-lot', params: { id: guildId, lotId: lot.id } }"
              class="rounded hover:underline focus-visible:outline-ring"
            >
              {{ title }} <ArrowUpRight class="inline size-4 text-muted-foreground" aria-hidden="true" />
            </RouterLink>
          </h3>
        </header>
        <div class="lot-time flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Clock3 class="size-3.5 shrink-0" aria-hidden="true" />
          <template v-if="active">
            <span v-if="remaining">До конца</span>
            <time :datetime="lot.ends_at" :title="formatBankDateTime(lot.ends_at)" class="font-medium tabular-nums text-foreground">
              {{ countdown }}
            </time>
          </template>
          <template v-else>
            {{ lot.status === 'cancelled' ? 'Отменён' : 'Закрыт' }}
            <time v-if="lot.closed_at" :datetime="lot.closed_at">{{ formatBankDateTime(lot.closed_at) }}</time>
          </template>
        </div>
        <dl class="lot-values grid gap-x-3 gap-y-2">
          <div>
            <dt>Начальная цена</dt>
            <dd>{{ lot.start_price.toLocaleString('ru-RU') }} ДКП</dd>
          </div>
          <div>
            <dt>{{ active ? 'Текущая ставка' : 'Последняя ставка' }}</dt>
            <dd>{{ lot.current_bid_amount == null ? 'Нет ставок' : lot.current_bid_amount.toLocaleString('ru-RU') + ' ДКП' }}</dd>
          </div>
          <div>
            <dt>{{ active ? 'Лидер' : 'Победитель' }}</dt>
            <dd>{{ bidder || '—' }}</dd>
          </div>
        </dl>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 sm:px-5">
        <Button
          variant="ghost"
          size="sm"
          :aria-expanded="expanded"
          :aria-controls="'auction-bids-' + lot.id"
          @click="emit('toggle')"
        >
          Ставки ({{ lot.bids?.length ?? 0 }})
          <ChevronDown class="size-4" :class="{ 'rotate-180': expanded }" aria-hidden="true" />
        </Button>
        <div v-if="active" class="flex flex-wrap items-center gap-2">
          <Button
            v-if="canClose"
            variant="outline"
            size="sm"
            aria-label="Закрыть лот"
            title="Закрыть лот"
            @click="emit('close')"
          >
            <LockKeyhole aria-hidden="true" />
            <span class="hidden sm:inline">Закрыть лот</span>
          </Button>
          <Button size="sm" :disabled="!remaining" @click="emit('bid')">
            <Gavel aria-hidden="true" />
            Сделать ставку
          </Button>
        </div>
      </div>

      <section
        v-show="expanded"
        :id="'auction-bids-' + lot.id"
        :aria-label="'История ставок — ' + title"
        class="border-t bg-muted/20"
      >
        <AuctionBidHistory v-if="expanded" :guild-id="guildId" :bids="lot.bids ?? []" />
      </section>
    </article>
  </Card>
</template>

<style scoped src="@/widgets/guild-bank/ui/bank-item-surface.css"></style>

<style scoped>
.auction-lot {
  container-type: inline-size;
}

.lot-overview {
  display: grid;
  align-items: start;
  gap: 0.5rem 1rem;
  padding: 1rem;
}

.lot-values {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 0.25rem;
  border-top: 1px solid var(--border);
  padding-top: 0.75rem;
}

@container (min-width: 21rem) {
  .lot-values {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (min-width: 43rem) {
  .lot-overview {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
    grid-template-areas:
      "title values"
      "time  values";
    padding: 1.25rem;
  }

  .lot-title {
    grid-area: title;
  }

  .lot-time {
    grid-area: time;
  }

  .lot-values {
    grid-area: values;
    align-self: center;
    margin: 0;
    border: 0;
    padding: 0;
  }
}

.lot-values dt {
  color: var(--muted-foreground);
  font-size: 0.75rem;
}
.lot-values dd {
  margin-top: 0.25rem;
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>
