<script setup lang="ts">
import { ref } from 'vue';
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from 'radix-vue';
import ClientOnly from '@/shared/ui/ClientOnly.vue';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
  size?: 'compact' | 'medium' | 'large' | 'wide' | 'workspace';
  desktopPlacement?: 'center' | 'right';
  mobilePlacement?: 'bottom' | 'right';
  title?: string;
  flush?: boolean;
  dismissible?: boolean;
}>(), {
  size: 'compact',
  desktopPlacement: 'center',
  dismissible: true,
});

const open = defineModel<boolean>('open', { default: false });
const swipeStart = ref<number | null>(null);
let opener: HTMLElement | null = null;

function requestOpen(next: boolean) {
  if (next || props.dismissible) open.value = next;
}

function focusPanel(event: Event) {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (window.matchMedia('(max-width: 767px)').matches && event.target instanceof HTMLElement) {
    event.preventDefault();
    event.target.focus({ preventScroll: true });
  }
}

function restoreFocus(event: Event) {
  if (opener?.isConnected) {
    event.preventDefault();
    opener.focus({ preventScroll: true });
  }
}

function beginSwipe(event: PointerEvent) {
  if (!props.dismissible || !event.isPrimary || event.button !== 0) return;
  swipeStart.value = event.clientY;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function endSwipe(event: PointerEvent) {
  if (swipeStart.value !== null && event.clientY - swipeStart.value >= 48) requestOpen(false);
  swipeStart.value = null;
}
</script>

<template>
  <DialogRoot :open="open" @update:open="requestOpen">
    <DialogTrigger v-if="$slots.trigger" as-child>
      <slot name="trigger" />
    </DialogTrigger>
    <ClientOnly>
      <DialogPortal>
        <DialogOverlay
          class="modal-backdrop fixed inset-0 z-50 bg-black/55"
          :class="{ 'md:bg-black/80': desktopPlacement === 'right' }"
        />
        <DialogContent
          v-bind="$attrs"
          tabindex="-1"
          class="modal-panel fixed z-50 border border-border bg-background text-foreground shadow-2xl outline-none"
          :data-size="size"
          :data-desktop-placement="desktopPlacement"
          :data-mobile-placement="mobilePlacement"
          :data-flush="flush || undefined"
          @open-auto-focus="focusPanel"
          @close-auto-focus="restoreFocus"
        >
          <div
            v-if="mobilePlacement !== 'right'"
            aria-hidden="true"
            class="modal-handle"
            @pointerdown="beginSwipe"
            @pointerup="endSwipe"
            @pointercancel="swipeStart = null"
          />
          <DialogTitle v-if="title" class="sr-only">{{ title }}</DialogTitle>
          <slot />
        </DialogContent>
      </DialogPortal>
    </ClientOnly>
  </DialogRoot>
</template>

<style scoped>
.modal-panel {
  --panel-width: 28rem;
  --panel-padding: 1.25rem;
  inset: auto 0 0;
  width: 100%;
  max-height: calc(100dvh - max(0.75rem, env(safe-area-inset-top)));
  padding: 0 var(--panel-padding) max(var(--panel-padding), env(safe-area-inset-bottom));
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 1.25rem 1.25rem 0 0;
}

.modal-panel[data-size="medium"] {
  --panel-width: 34rem;
}
.modal-panel[data-size="large"] {
  --panel-width: 46rem;
}
.modal-panel[data-size="wide"] {
  --panel-width: 64rem;
}
.modal-panel[data-size="workspace"] {
  --panel-width: 88rem;
}
.modal-panel[data-flush] {
  --panel-padding: 0px;
}

.modal-handle {
  display: grid;
  flex: none;
  place-items: center;
  width: 6rem;
  height: 1.5rem;
  margin-inline: auto;
  touch-action: none;
}

.modal-handle::after {
  width: 2.25rem;
  height: 0.25rem;
  background: currentColor;
  border-radius: 1rem;
  opacity: 0.25;
  content: '';
}

.modal-panel[data-state="open"] {
  animation: sheet-in var(--panel-enter-duration, 200ms) ease-out;
}
.modal-panel[data-state="closed"] {
  animation: sheet-out var(--panel-exit-duration, 150ms) ease-in;
}
.modal-backdrop[data-state="open"] {
  animation: backdrop-in 180ms ease-out;
}
.modal-backdrop[data-state="closed"] {
  animation: backdrop-out 150ms ease-in;
}

@keyframes sheet-in {
  from {
    transform: var(--sheet-offset, translateY(100%));
  }
  to {
    transform: translateY(0);
  }
}

@keyframes sheet-out {
  to {
    transform: var(--sheet-offset, translateY(100%));
  }
}

@keyframes backdrop-out {
  to {
    opacity: 0;
  }
}

@keyframes backdrop-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes dialog-in {
  from {
    opacity: 0;
    transform: scale(0.98);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes dialog-out {
  to {
    opacity: 0;
    transform: scale(0.98);
  }
}

@media (max-width: 767px) {
  .modal-panel[data-mobile-placement="right"] {
    --sheet-offset: translateX(100%);
    inset: 0 0 0 auto;
    width: min(82vw, 22rem);
    max-height: none;
    padding: max(1rem, env(safe-area-inset-top)) 1rem max(1rem, env(safe-area-inset-bottom));
    border-width: 0 0 0 1px;
    border-radius: 0;
  }
}

@media (min-width: 768px) {
  .modal-panel {
    --panel-padding: 1.5rem;
    inset: 50% auto auto 50%;
    translate: -50% -50%;
    width: min(var(--panel-width), calc(100% - 3rem));
    max-height: calc(100dvh - 3rem);
    padding: var(--panel-padding);
    border-radius: 1rem;
  }

  .modal-panel:where([data-desktop-placement="center"])[data-state="open"] {
    animation-name: dialog-in;
  }

  .modal-panel:where([data-desktop-placement="center"])[data-state="closed"] {
    animation-name: dialog-out;
  }

  .modal-panel[data-desktop-placement="right"] {
    --panel-enter-duration: 500ms;
    --panel-exit-duration: 300ms;
    --sheet-offset: translateX(100%);
    inset: 0 0 0 auto;
    translate: none;
    width: var(--sheet-width, 24rem);
    max-height: none;
    border-width: 0 0 0 1px;
    border-radius: 0;
  }

  .modal-handle {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .modal-panel[data-state],
  .modal-backdrop[data-state] {
    animation: none;
  }
}
</style>
