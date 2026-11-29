<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle } from 'radix-vue';
import { Button } from '@/shared/ui';
import type { GuildBankGrantDkpConfirmation } from '@/shared/api/guildBankApi';

defineProps<{
  info: GuildBankGrantDkpConfirmation | null;
  saving: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });

const emit = defineEmits<{
  confirm: [];
  close: [];
}>();
</script>

<template>
  <ResponsiveModal
    class="reading-theme"
    v-if="info"
    :open="open"
    size="compact"
    flush
    :dismissible="!saving"
    :aria-describedby="undefined"
    @update:open="emit('close')"
  >
    <div class="border-b border-border px-4 py-3">
      <DialogTitle class="text-base font-semibold">Недостаточно ДКП</DialogTitle>
    </div>
    <div class="space-y-3 px-4 py-4 text-sm">
      <p>
        У участника {{ info.balance }} ДКП, для выдачи нужно {{ info.charged }}.
        После выдачи баланс станет
        <span class="font-medium text-destructive">{{ info.balance_after }}</span>.
      </p>
      <p class="text-muted-foreground">Продолжить выдачу с отрицательным балансом?</p>
    </div>
    <div class="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
      <Button variant="outline" :disabled="saving" @click="emit('close')">Отмена</Button>
      <Button :disabled="saving" @click="emit('confirm')">
        {{ saving ? 'Выдача…' : 'Выдать' }}
      </Button>
    </div>
  </ResponsiveModal>
</template>
