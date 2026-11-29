<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatBankDateTime } from '@/features/guild-bank';
import type { GuildAuctionBid } from '@/shared/api/guildAuctionApi';
import { Avatar, Button } from '@/shared/ui';

const props = withDefaults(defineProps<{
  guildId: number;
  bids: GuildAuctionBid[];
  initialCount?: number;
}>(), {
  initialCount: 5,
});

const sortedBids = computed(() => [...props.bids].sort(
  (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
));
const visibleCount = ref(props.initialCount);
</script>

<template>
  <p v-if="!bids.length" class="p-4 text-sm text-muted-foreground sm:px-5">По этому лоту ставок пока нет.</p>
  <ul v-else class="divide-y">
    <li v-for="bid in sortedBids.slice(0, visibleCount)" :key="bid.id" class="flex items-center gap-3 px-4 py-3 sm:px-5">
      <Avatar
        class="size-8 rounded-lg"
        fallback-class="rounded-lg text-xs"
        :src="bid.character_avatar_url || undefined"
        :fallback="(bid.character_name || bid.user_name || '?').slice(0, 1)"
        alt=""
        aria-hidden="true"
      />
      <div class="grid min-w-0 flex-1 gap-0.5">
        <RouterLink
          v-if="bid.character_id"
          :to="{ name: 'guild-roster-member', params: { id: guildId, characterId: bid.character_id } }"
          class="reading-link w-fit max-w-full text-sm font-medium wrap-anywhere"
        >
          {{ bid.character_name || bid.user_name || 'Пользователь' }}
        </RouterLink>
        <span v-else class="text-sm font-medium wrap-anywhere">{{ bid.character_name || bid.user_name || 'Пользователь' }}</span>
        <time :datetime="bid.created_at" class="text-xs text-muted-foreground">{{ formatBankDateTime(bid.created_at) }}</time>
      </div>
      <span class="text-sm font-semibold tabular-nums">{{ bid.amount.toLocaleString('ru-RU') }} ДКП</span>
    </li>
  </ul>
  <div v-if="bids.length > visibleCount" class="border-t px-4 py-2">
    <Button variant="ghost" size="sm" @click="visibleCount += 10">Показать ещё ставки</Button>
  </div>
</template>
