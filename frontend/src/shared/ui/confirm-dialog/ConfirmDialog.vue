<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle, DialogDescription } from 'radix-vue';
import { Button } from '@/shared/ui';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    loading?: boolean;
    confirmVariant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  }>(),
  {
    confirmLabel: 'Подтвердить',
    cancelLabel: 'Отмена',
    loading: false,
    confirmVariant: 'destructive',
  }
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm'): void;
}>();

function onOpenChange(value: boolean) {
  emit('update:open', value);
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <ResponsiveModal
    :open="open"
    :dismissible="!loading"
    @update:open="onOpenChange"
    :aria-describedby="undefined"
  >
    <DialogTitle class="text-lg font-semibold">
      {{ title }}
    </DialogTitle>
    <DialogDescription v-if="description || $slots.description" class="text-sm text-muted-foreground">
      <slot name="description">
        {{ description }}
      </slot>
    </DialogDescription>
    <div class="flex justify-end gap-2 pt-4">
      <Button variant="outline" :disabled="loading" @click="close">
        {{ cancelLabel }}
      </Button>
      <Button
        :variant="confirmVariant"
        :disabled="loading"
        @click="emit('confirm')"
      >
        {{ loading ? '…' : confirmLabel }}
      </Button>
    </div>
  </ResponsiveModal>
</template>
