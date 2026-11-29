<script setup lang="ts">
import {
  DropdownMenuPortal,
  DropdownMenuContent as Root,
} from 'radix-vue';
import type { ClassValue } from 'clsx';
import { cn } from '@/shared/lib/utils';
import ClientOnly from '@/shared/ui/ClientOnly.vue';

interface Props {
  class?: ClassValue;
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  collisionPadding?: number;
  /** 'always' — надёжнее при повторном открытии после смены контента триггера (иконка темы и т.п.) */
  updatePositionStrategy?: 'optimized' | 'always';
}

const props = withDefaults(defineProps<Props>(), {
  align: 'end',
  sideOffset: 4,
  updatePositionStrategy: 'always',
});
</script>

<template>
  <ClientOnly>
  <DropdownMenuPortal>
    <Root
      :align="props.align"
      :side-offset="props.sideOffset"
      :collision-padding="props.collisionPadding"
      :update-position-strategy="props.updatePositionStrategy"
      :class="cn(
        'z-50 min-w-[8rem] overflow-hidden rounded-lg border border-border/80 bg-popover p-1.5 text-popover-foreground shadow-lg shadow-black/5',
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
        'data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
        props.class
      )"
    >
      <slot />
    </Root>
  </DropdownMenuPortal>
  </ClientOnly>
</template>
