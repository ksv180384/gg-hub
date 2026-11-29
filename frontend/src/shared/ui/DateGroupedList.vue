<script setup lang="ts" generic="Row">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { CalendarDays, ChevronDown, ChevronUp } from '@lucide/vue';
import Button from './button/Button.vue';

const props = withDefaults(defineProps<{
  groups: ReadonlyMap<string, Row[]>;
  unit?: 'day' | 'month';
  headingTag?: 'h2' | 'h3';
}>(), {
  unit: 'day',
  headingTag: 'h3',
});
defineSlots<{
  default(props: { label: string; rows: Row[] }): unknown;
}>();

const list = ref<HTMLElement | null>(null);
const previousLabel = computed(() => props.unit === 'month' ? 'К предыдущему месяцу' : 'К предыдущей дате');
const nextLabel = computed(() => props.unit === 'month' ? 'К следующему месяцу' : 'К следующей дате');

let frame = 0;
let interruption: AbortController | undefined;

function stopScroll() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  interruption?.abort();
  interruption = undefined;
}

function goToGroup(index: number) {
  const section = list.value?.children.item(index);
  if (!(section instanceof HTMLElement)) return;
  stopScroll();
  section.querySelector<HTMLElement>(props.headingTag)?.focus({ preventScroll: true });

  const from = window.scrollY;
  const inset = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const to = Math.max(0, Math.min(maxScroll, from + section.getBoundingClientRect().top - inset));
  if (Math.abs(to - from) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo({ top: to, behavior: 'instant' });
    return;
  }

  interruption = new AbortController();
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(event, stopScroll, { passive: true, signal: interruption.signal });
  }

  const start = performance.now();
  function advance(now: number) {
    const progress = Math.max(0, Math.min(1, (now - start) / 240));
    const eased = 1 - (1 - progress) ** 3;
    window.scrollTo({ top: from + (to - from) * eased, behavior: 'instant' });
    if (progress < 1) frame = requestAnimationFrame(advance);
    else stopScroll();
  }
  frame = requestAnimationFrame(advance);
}

watch(() => props.groups, stopScroll);
onBeforeUnmount(stopScroll);
</script>

<template>
  <div ref="list">
    <section
      v-for="([label, rows], index) in groups"
      :key="label"
      :aria-label="label"
      class="date-section"
    >
      <div class="date-bar flex min-h-10 items-center justify-between gap-3 border-y px-4 sm:px-6">
        <component
          :is="headingTag"
          tabindex="-1"
          class="flex items-center gap-2 rounded text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <CalendarDays aria-hidden="true" class="size-3.5 shrink-0 text-muted-foreground" />
          <span class="first-letter:uppercase">{{ label }}</span>
        </component>
        <div class="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon"
            class="size-10 sm:size-8"
            :aria-label="previousLabel"
            :title="previousLabel"
            :disabled="index === 0"
            @click="goToGroup(index - 1)"
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class="size-10 sm:size-8"
            :aria-label="nextLabel"
            :title="nextLabel"
            :disabled="index === groups.size - 1"
            @click="goToGroup(index + 1)"
          >
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
      </div>
      <slot :label="label" :rows="rows" />
    </section>
  </div>
</template>

<style scoped>
.date-section {
  scroll-margin-top: var(--sticky-header-offset, 0px);
}

.date-bar {
  position: sticky;
  top: var(--sticky-header-offset, 0px);
  z-index: 5;
  background-color: color-mix(in srgb, var(--muted) 55%, var(--card));
}
</style>
