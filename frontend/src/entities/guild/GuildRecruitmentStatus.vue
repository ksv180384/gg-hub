<script setup lang="ts">
defineProps<{ recruiting: boolean }>();
</script>

<template>
  <span class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
    <span
      class="size-2 shrink-0 rounded-full"
      :class="recruiting ? 'bg-emerald-600 dark:bg-emerald-400' : 'border border-current'"
      aria-hidden="true"
    />
    {{ recruiting ? 'Набор открыт' : 'Набор закрыт' }}
  </span>
</template>
