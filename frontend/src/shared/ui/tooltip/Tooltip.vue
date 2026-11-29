<script setup lang="ts">
import { computed, ref } from 'vue';
import { TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'radix-vue';
import { cn } from '@/shared/lib/utils';
import ClientOnly from '@/shared/ui/ClientOnly.vue';

interface Props {
  content?: string | null;
  side?: 'top' | 'right' | 'bottom' | 'left';
  class?: string;
  openOnTouch?: boolean;
  disableHoverableContent?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  content: '',
  side: 'top',
  disableHoverableContent: undefined,
});

const hasContent = computed(() => (props.content ?? '').trim().length > 0);
const open = ref(false);
let touchPointer = false;

function trackPointer(event: PointerEvent) {
  touchPointer = event.pointerType === 'touch';
}

function toggleOnTouch(event: MouseEvent) {
  if (!props.openOnTouch || !touchPointer || event.detail === 0) return;
  event.stopImmediatePropagation();
  open.value = !open.value;
}
</script>

<template>
  <TooltipRoot
    v-if="hasContent"
    v-model:open="open"
    :delay-duration="150"
    :disable-hoverable-content="disableHoverableContent"
  >
    <TooltipTrigger
      as-child
      @pointerdown.capture="trackPointer"
      @click.capture="toggleOnTouch"
    >
      <slot />
    </TooltipTrigger>
    <ClientOnly>
    <TooltipPortal>
      <TooltipContent
        :side="side"
        :side-offset="6"
        :class="cn(
          'z-50 max-w-xs rounded-md border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md',
          'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          'data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          props.class
        )"
      >
        {{ content }}
      </TooltipContent>
    </TooltipPortal>
    </ClientOnly>
  </TooltipRoot>
  <slot v-else />
</template>
