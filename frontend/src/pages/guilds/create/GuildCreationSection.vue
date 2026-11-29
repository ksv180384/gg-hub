<script setup lang="ts">
import { useId, type Component } from 'vue';

defineProps<{
  title: string;
  icon: Component;
  hint?: string;
}>();

const headingId = useId();
</script>

<template>
  <section :aria-labelledby="headingId" class="creation-section grid items-start gap-4 p-5 sm:p-7">
    <div class="min-w-0">
      <h2 :id="headingId" class="flex items-center gap-2 font-semibold">
        <component :is="icon" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {{ title }}
      </h2>
      <p v-if="hint" class="mt-1 text-sm leading-relaxed text-muted-foreground">{{ hint }}</p>
    </div>
    <div class="grid min-w-0 content-start gap-4">
      <slot />
    </div>
  </section>
</template>

<style scoped>
@container (min-width: 42rem) {
  .creation-section {
    grid-template-columns: minmax(10rem, 1fr) minmax(0, 2.15fr);
    gap: 2rem;
  }
}
</style>
