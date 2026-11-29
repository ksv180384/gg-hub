<script setup lang="ts">
import { computed } from 'vue';
import { Ban, CheckCheck, Clock3, Gavel, LockKeyhole } from '@lucide/vue';
import { formatBankDateTime } from '@/features/guild-bank';
import type { GuildAuctionLot } from '@/shared/api/guildAuctionApi';
import { Badge, Button, Card } from '@/shared/ui';
import BankItemTier from '@/widgets/guild-bank/ui/BankItemTier.vue';
import { auctionSecondsLeft, formatAuctionCountdown } from './auctionCountdown';

const props = defineProps<{
  lot: GuildAuctionLot;
  guildId: number;
  now: number;
  canClose: boolean;
}>();
const emit = defineEmits<{
  bid: [];
  close: [];
}>();

const active = computed(() => props.lot.status === 'active');
const remaining = computed(() => auctionSecondsLeft(props.lot.ends_at, props.now));
const statuses = {
  active: { text: 'Идут торги', icon: Gavel },
  closed: { text: 'Торги завершены', icon: CheckCheck },
  cancelled: { text: 'Лот отменён', icon: Ban },
};
const leader = computed(() => {
  const lot = props.lot;
  if (lot.status === 'cancelled' || lot.current_bid_amount == null) return null;
  return lot.current_bid_character_name || lot.winner_user_name || lot.current_bid_user_name;
});
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <header
      class="bank-item-surface grid gap-3 p-4 sm:p-6"
      :style="{ '--tier-color': lot.item?.tier?.color ?? 'var(--muted)' }"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-2.5">
          <BankItemTier :tier="lot.item?.tier ?? null" />
          <span class="text-sm text-muted-foreground">{{ lot.quantity.toLocaleString('ru-RU') }} шт.</span>
        </div>
        <Badge variant="outline" class="gap-1.5 rounded-full bg-card/70 font-medium">
          <component :is="statuses[lot.status].icon" class="size-3.5" aria-hidden="true" />
          {{ active && !remaining ? 'Время истекло' : statuses[lot.status].text }}
        </Badge>
      </div>
      <h1 id="lot-title" class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
        {{ lot.item?.name || 'Лот #' + lot.id }}
      </h1>
      <p v-if="lot.item?.description?.trim()" class="max-w-prose text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
        {{ lot.item.description }}
      </p>
    </header>

    <dl class="lot-prices grid gap-4 border-t p-4 sm:px-6">
      <div>
        <dt>{{ active ? 'Текущая ставка' : 'Последняя ставка' }}</dt>
        <dd class="text-lg font-semibold">
          {{ lot.current_bid_amount == null ? 'Нет ставок' : lot.current_bid_amount.toLocaleString('ru-RU') + ' ДКП' }}
        </dd>
      </div>
      <div>
        <dt>Начальная цена</dt>
        <dd>{{ lot.start_price.toLocaleString('ru-RU') }} ДКП</dd>
      </div>
      <div v-if="lot.status !== 'cancelled'">
        <dt>{{ active ? 'Лидер' : 'Победитель' }}</dt>
        <dd>
          <RouterLink
            v-if="leader && lot.current_bid_character_id"
            :to="{ name: 'guild-roster-member', params: { id: guildId, characterId: lot.current_bid_character_id } }"
            class="reading-link"
          >
            {{ leader }}
          </RouterLink>
          <template v-else>{{ leader || (active ? 'Пока нет' : 'Без победителя') }}</template>
        </dd>
      </div>
    </dl>

    <div class="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
      <div class="flex items-start gap-2">
        <Clock3 class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div class="grid gap-0.5 text-sm">
          <template v-if="active">
            <span class="font-medium tabular-nums">
              {{ remaining ? 'До конца ' + formatAuctionCountdown(remaining) : 'Торги заканчиваются' }}
            </span>
            <time :datetime="lot.ends_at" class="text-xs text-muted-foreground">
              {{ formatBankDateTime(lot.ends_at) }}
            </time>
          </template>
          <span v-else class="text-muted-foreground">
            {{ lot.status === 'cancelled' ? 'Отменён' : 'Закрыт' }}
            <time v-if="lot.closed_at" :datetime="lot.closed_at">{{ formatBankDateTime(lot.closed_at) }}</time>
          </span>
        </div>
      </div>
      <div v-if="active" class="flex flex-wrap gap-2">
        <Button v-if="canClose" variant="outline" size="sm" @click="emit('close')">
          <LockKeyhole aria-hidden="true" />
          Закрыть лот
        </Button>
        <Button size="sm" :disabled="!remaining" @click="emit('bid')">
          <Gavel aria-hidden="true" />
          Сделать ставку
        </Button>
      </div>
    </div>
  </Card>
</template>

<style scoped src="@/widgets/guild-bank/ui/bank-item-surface.css"></style>

<style scoped>
.lot-prices {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
}

.lot-prices dt {
  color: var(--muted-foreground);
  font-size: 0.75rem;
}

.lot-prices dd {
  margin-top: 0.25rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>
