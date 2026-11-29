<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { useSlots, computed } from 'vue';
import { DialogTitle, DialogDescription, DialogClose } from 'radix-vue';
import { cn } from '@/shared/lib/utils';

interface Props {
  open?: boolean;
  mobilePlacement?: 'bottom' | 'right';
  class?: string;
}

const props = defineProps<Props>();

const open = defineModel<boolean>('open', { default: false });
const slots = useSlots();
const hasToolbarStart = computed(() => !!slots['toolbar-start']);
</script>

<template>
  <ResponsiveModal
    v-model:open="open"
    desktop-placement="right"
    :mobile-placement="mobilePlacement"
    :class="cn('flex flex-col gap-4', props.class)"
  >
    <template v-if="slots.trigger" #trigger>
      <slot name="trigger" />
    </template>
    <DialogTitle class="sr-only">
      <slot name="title">Меню</slot>
    </DialogTitle>
    <DialogDescription class="sr-only">
      <slot name="description">Навигация</slot>
    </DialogDescription>
    <div
      v-if="hasToolbarStart"
      class="flex shrink-0 items-center justify-between gap-3 border-b border-border pb-4"
    >
      <div class="min-w-0 flex-1 truncate text-lg font-semibold leading-tight">
        <slot name="toolbar-start" />
      </div>
      <DialogClose
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-2xl leading-none opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary"
        aria-label="Закрыть"
      >
        <span class="leading-none">×</span>
      </DialogClose>
    </div>
    <slot />
    <DialogClose
      v-if="!hasToolbarStart"
      class="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary"
      aria-label="Закрыть"
    >
      <slot name="close">
        <span class="text-2xl leading-none">×</span>
      </slot>
    </DialogClose>
  </ResponsiveModal>
</template>
