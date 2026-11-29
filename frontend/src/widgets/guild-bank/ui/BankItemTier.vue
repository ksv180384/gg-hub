<script setup lang="ts">
import { Layers } from '@lucide/vue';
import type { GuildBankItemTier } from '@/shared/api/guildBankApi';

defineProps<{ tier: GuildBankItemTier | null }>();
</script>

<template>
  <span
    class="tier-label inline-flex w-fit max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium wrap-anywhere"
    :style="{ '--tier-color': tier?.color ?? 'var(--muted-foreground)' }"
  >
    <Layers class="size-3.5 shrink-0" aria-hidden="true" />
    {{ tier?.name ?? 'Без тира' }}
  </span>
</template>

<style scoped>
.tier-label {
  border: 1px solid color-mix(in srgb, var(--tier-color) 44%, var(--border));
  border-inline-start: 0.4rem solid var(--tier-color);
  background: color-mix(in srgb, var(--tier-color) 16%, var(--card));
  color: var(--card-foreground);
}
</style>
