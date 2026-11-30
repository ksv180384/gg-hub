<script setup lang="ts">
import { onBeforeUnmount, onDeactivated, ref } from 'vue';
import { ArrowDown, ArrowUp, ChevronRight } from '@lucide/vue';
import type { Localization } from '@/shared/api/gamesApi';
import { Button, Card } from '@/shared/ui';

defineProps<{
  localization: Localization;
  previous?: Localization;
  next?: Localization;
}>();

const expanded = ref(true);
const body = ref<HTMLElement | null>(null);
let releaseScrollAnchor: (() => void) | undefined;

function sectionId(id: number) {
  return `server-localization-${id}`;
}

function goToLocalization(localization: Localization) {
  const id = sectionId(localization.id);
  document.getElementById(`${id}-toggle`)?.focus({ preventScroll: true });
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'instant' : 'smooth' });
}

function stopAnchoring() {
  releaseScrollAnchor?.();
  releaseScrollAnchor = undefined;
}

function anchorPinnedHeader(panel: HTMLElement) {
  const section = panel.parentElement;
  const startHeight = panel.getBoundingClientRect().height;
  if (!section || !startHeight) return;

  const inset = parseFloat(getComputedStyle(section).scrollMarginTop);
  const hiddenAbove = inset - section.getBoundingClientRect().top;
  if (hiddenAbove <= 0) return;

  // Return only the scrolled-past part of the list, in step with its height.
  const endScroll = window.scrollY - hiddenAbove;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const fraction = Math.min(1, entry.contentRect.height / startHeight);
    window.scrollTo({ top: endScroll + hiddenAbove * fraction, behavior: 'instant' });
    if (fraction === 0) stopAnchoring();
  });
  observer.observe(panel);

  const interruption = new AbortController();
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(event, stopAnchoring, { passive: true, signal: interruption.signal });
  }
  releaseScrollAnchor = () => {
    observer.disconnect();
    interruption.abort();
  };
}

function toggle() {
  stopAnchoring();
  if (expanded.value && body.value) anchorPinnedHeader(body.value);
  expanded.value = !expanded.value;
}

onDeactivated(stopAnchoring);
onBeforeUnmount(stopAnchoring);
</script>

<template>
  <Card
    :id="sectionId(localization.id)"
    role="region"
    :aria-label="localization.name"
    class="localization-section min-w-0 shadow-none"
  >
    <header class="localization-header flex items-center gap-1 rounded-xl bg-card px-2 py-1.5 sm:px-4">
      <h3 class="min-w-0">
        <Button
          :id="`${sectionId(localization.id)}-toggle`"
          variant="ghost"
          class="h-auto min-h-10 max-w-full justify-start gap-2 whitespace-normal px-2 text-left text-foreground"
          :aria-expanded="expanded"
          :aria-controls="`${sectionId(localization.id)}-body`"
          @click="toggle"
        >
          <ChevronRight
            aria-hidden="true"
            class="motion-safe:transition-transform"
            :class="{ 'rotate-90': expanded }"
          />
          <span class="break-all font-semibold">{{ localization.name }}</span>
          <span class="break-all rounded border px-1.5 py-0.5 text-xs font-medium uppercase text-muted-foreground">
            {{ localization.code }}
          </span>
        </Button>
      </h3>
      <div v-if="previous || next" class="flex shrink-0">
        <Button
          variant="ghost"
          size="icon"
          class="size-10 sm:size-8"
          aria-label="К предыдущей локализации"
          :title="previous?.name"
          :disabled="!previous"
          @click="previous && goToLocalization(previous)"
        >
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="size-10 sm:size-8"
          aria-label="К следующей локализации"
          :title="next?.name"
          :disabled="!next"
          @click="next && goToLocalization(next)"
        >
          <ArrowDown aria-hidden="true" />
        </Button>
      </div>
      <span class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
        <span class="sr-only sm:not-sr-only">Серверов · </span>{{ localization.servers?.length ?? 0 }}
      </span>
    </header>
    <div
      :id="`${sectionId(localization.id)}-body`"
      ref="body"
      :inert="!expanded"
      class="server-list"
      :class="{ 'is-collapsed': !expanded }"
    >
      <div class="min-h-0 overflow-clip">
        <div class="border-t p-4 sm:p-5">
          <slot />
        </div>
      </div>
    </div>
  </Card>
</template>

<style scoped>
.localization-section {
  scroll-margin-top: var(--sticky-header-offset, 0px);
}

.localization-header {
  position: sticky;
  top: var(--sticky-header-offset, 0px);
  z-index: 5;
}

.server-list {
  display: grid;
  grid-template-rows: 1fr;
}

.server-list.is-collapsed {
  grid-template-rows: 0fr;
  visibility: hidden;
}

@media (prefers-reduced-motion: no-preference) {
  .server-list {
    transition: grid-template-rows 160ms ease-out, visibility 160ms;
  }
}
</style>
