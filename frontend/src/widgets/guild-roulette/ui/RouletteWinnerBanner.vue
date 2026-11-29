<script setup lang="ts">
import { Trophy, X } from '@lucide/vue';
import { Button } from '@/shared/ui';

defineProps<{ winnerName: string | null }>();
defineEmits<{ dismiss: [] }>();
</script>

<template>
  <div class="winner-banner">
    <span class="winner-medal" aria-hidden="true">
      <Trophy class="size-5" :stroke-width="1.8" />
    </span>
    <div role="status" aria-atomic="true" class="relative min-w-0">
      <p class="text-xs font-semibold text-[#77533f] dark:text-[#e4bcaa]">Победитель</p>
      <p
        :title="winnerName ?? undefined"
        class="truncate text-lg leading-tight font-semibold tracking-tight sm:text-xl"
      >
        {{ winnerName }}
      </p>
    </div>
    <Button
      variant="ghost"
      size="icon"
      class="relative size-8 shrink-0 justify-self-end rounded-full"
      aria-label="Скрыть результат"
      @click="$emit('dismiss')"
    >
      <X aria-hidden="true" />
    </Button>
  </div>
</template>

<style scoped>
.winner-banner {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  height: 4.5rem;
  overflow: hidden;
  padding-inline: 0.875rem 0.5rem;
  border: 1px solid color-mix(in srgb, #c19480 42%, var(--border));
  border-radius: 0.875rem;
  background: linear-gradient(105deg, #dbad9630, #dbad960c 70%), var(--card);
}

.winner-banner::before {
  content: '';
  position: absolute;
  z-index: -1;
  right: -1.75rem;
  width: 8.75rem;
  height: 8.75rem;
  border-radius: 50%;
  background: repeating-radial-gradient(circle, transparent 0 10px, #c99e8e20 11px 12px);
}

.winner-medal {
  display: grid;
  width: 2.6rem;
  height: 2.6rem;
  place-items: center;
  border: 1px solid #d5b2a1;
  border-radius: 50%;
  background: #efd0bc;
  color: #694d44;
}

@media (prefers-reduced-motion: no-preference) {
  .winner-medal {
    animation: medal-arrival 300ms ease-out;
  }

  @keyframes medal-arrival {
    from {
      opacity: 0;
      transform: scale(0.82) rotate(-12deg);
    }
    to {
      opacity: 1;
      transform: scale(1) rotate(0);
    }
  }
}
</style>
