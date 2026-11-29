<script setup lang="ts">
import { X } from '@lucide/vue';
import { DialogClose, DialogDescription, DialogTitle } from 'radix-vue';

defineProps<{
  title: string;
  description: string;
  busy?: boolean;
}>();
</script>

<template>
  <header class="flex items-start gap-3.5">
    <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
      <slot name="icon" />
    </span>
    <div class="min-w-0 flex-1">
      <DialogTitle class="text-xl font-semibold leading-tight tracking-tight">{{ title }}</DialogTitle>
      <DialogDescription class="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        {{ description }}
      </DialogDescription>
    </div>
    <DialogClose
      type="button"
      aria-label="Закрыть"
      :disabled="busy"
      class="-mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    >
      <X class="size-4" />
    </DialogClose>
  </header>
</template>
