<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle, DialogDescription } from 'radix-vue';
import { Button } from '@/shared/ui';
import type { GameClass } from '@/shared/api/gamesApi';

defineProps<{
  open: boolean;
  classToDelete: GameClass | null;
  loading: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm'): void;
}>();
</script>

<template>
  <ResponsiveModal
    :open="open"
    @update:open="emit('update:open', $event)"
  >
    <DialogTitle class="text-lg font-semibold">Удалить класс?</DialogTitle>
    <DialogDescription class="text-sm text-muted-foreground">
      Класс «{{ classToDelete?.name_ru || classToDelete?.name }}» будет удалён. Это действие нельзя отменить.
    </DialogDescription>
    <div class="flex justify-end gap-2">
      <Button variant="outline" @click="emit('update:open', false)">Отмена</Button>
      <Button variant="destructive" :disabled="loading" @click="emit('confirm')">
        {{ loading ? 'Удаление...' : 'Удалить' }}
      </Button>
    </div>
  </ResponsiveModal>
</template>
