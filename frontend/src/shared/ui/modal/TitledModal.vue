<script setup lang="ts">
import { X } from '@lucide/vue';
import { DialogTitle } from 'radix-vue';
import { Button } from '@/shared/ui';
import ResponsiveModal from './ResponsiveModal.vue';

withDefaults(defineProps<{
  open: boolean;
  title: string;
  subtitle?: string;
  size?: 'compact' | 'medium' | 'large' | 'wide';
  busy?: boolean;
}>(), { size: 'medium' });
const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <ResponsiveModal
    :open="open"
    :size="size"
    :dismissible="!busy"
    :aria-describedby="undefined"
    flush
    class="reading-theme flex flex-col overflow-hidden"
    @update:open="!$event && emit('close')"
  >
    <header class="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4">
      <div class="min-w-0">
        <DialogTitle class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">{{ title }}</DialogTitle>
        <p v-if="subtitle" class="mt-1 text-sm text-muted-foreground wrap-anywhere">{{ subtitle }}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="size-9 shrink-0 rounded-full"
        aria-label="Закрыть окно"
        :disabled="busy"
        @click="emit('close')"
      >
        <X aria-hidden="true" />
      </Button>
    </header>
    <div class="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="flex shrink-0 flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-6">
      <slot name="footer" />
    </footer>
  </ResponsiveModal>
</template>
