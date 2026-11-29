<script setup lang="ts">
import type { Component } from 'vue';
import { DialogClose, DialogTitle } from 'radix-vue';
import { CircleAlert, X } from '@lucide/vue';
import { Button, Card, ResponsiveModal, Spinner } from '@/shared/ui';
import HeaderActionButton from './HeaderActionButton.vue';

defineProps<{
  title: string;
  caption?: string;
  subtitle?: string;
  icon: Component;
  count: number;
  loading: boolean;
  error?: string;
  empty: boolean;
  emptyText: string;
}>();
const open = defineModel<boolean>('open', { required: true });
const emit = defineEmits<{
  retry: [];
  scroll: [event: Event];
}>();
</script>

<template>
  <ResponsiveModal
    v-model:open="open"
    desktop-placement="right"
    mobile-placement="bottom"
    flush
    :aria-describedby="undefined"
    class="reading-theme flex min-w-0 flex-col overflow-hidden! [--sheet-width:30rem]"
  >
    <template #trigger>
      <HeaderActionButton :label="title" :caption="caption || title">
        <span class="relative inline-flex size-5 items-center justify-center">
          <component :is="icon" class="size-[1.125rem]" aria-hidden="true" />
          <span
            v-if="count > 0"
            aria-hidden="true"
            class="absolute -top-2 -right-2 grid h-4 min-w-4 place-items-center rounded-full bg-foreground px-1 text-[10px] leading-none font-semibold text-background ring-1 ring-card"
          >
            {{ count > 9 ? '9+' : count }}
          </span>
        </span>
      </HeaderActionButton>
    </template>

    <header class="flex shrink-0 items-center gap-3 border-b bg-card px-4 pt-1 pb-4 md:px-6 md:py-5">
      <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-foreground text-background">
        <component :is="icon" class="size-5" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <DialogTitle class="text-xl leading-tight font-semibold tracking-tight">{{ title }}</DialogTitle>
        <p v-if="subtitle" class="mt-1 text-xs text-muted-foreground">{{ subtitle }}</p>
      </div>
      <DialogClose as-child>
        <Button variant="ghost" size="icon" class="size-11 shrink-0 rounded-full bg-muted/60" aria-label="Закрыть">
          <X aria-hidden="true" />
        </Button>
      </DialogClose>
    </header>
    <slot name="toolbar" />
    <div
      class="min-h-0 flex-auto overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
      @scroll="emit('scroll', $event)"
    >
      <Card
        v-if="loading || error || empty"
        :role="error ? 'alert' : 'status'"
        class="grid min-h-36 place-content-center justify-items-center gap-3 rounded-2xl p-5 text-center shadow-none"
      >
        <Spinner v-if="loading" class="size-6" />
        <component :is="error ? CircleAlert : icon" v-else class="size-6 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">{{ loading ? 'Загрузка…' : error || emptyText }}</p>
        <Button v-if="error && !loading" variant="outline" class="min-h-11 rounded-xl" @click="emit('retry')">
          Повторить
        </Button>
      </Card>
      <slot v-else />
    </div>
    <slot name="footer" />
  </ResponsiveModal>
</template>
