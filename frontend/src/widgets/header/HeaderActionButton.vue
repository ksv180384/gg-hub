<script setup lang="ts">
defineProps<{
  label: string;
  caption: string;
}>();
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    class="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted aria-expanded:text-foreground md:size-9 md:flex-none md:rounded-full"
  >
    <span class="relative inline-flex size-6 shrink-0 items-center justify-center md:size-8">
      <slot />
    </span>
    <span class="text-[10px] leading-4 md:hidden">{{ caption }}</span>
  </button>
</template>
