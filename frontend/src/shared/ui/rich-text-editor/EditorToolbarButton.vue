<script setup lang="ts">
import type { Component } from 'vue';
import { Tooltip } from '@/shared/ui';

defineProps<{
  label: string;
  icon: Component;
  active?: boolean;
  disabled?: boolean;
}>();
defineEmits<{ click: [] }>();
</script>

<template>
  <Tooltip :content="label" side="bottom">
    <button
      type="button"
      :aria-label="label"
      :aria-pressed="active || undefined"
      :disabled="disabled"
      class="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-foreground aria-pressed:text-background disabled:opacity-50"
      @mousedown.prevent
      @click="$emit('click')"
    >
      <component :is="icon" class="size-4" aria-hidden="true" />
    </button>
  </Tooltip>
</template>
