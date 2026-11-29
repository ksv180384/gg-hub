<script setup lang="ts">
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import type { GuildBankGrant, GuildBankItem } from '@/shared/api/guildBankApi';

defineProps<{
  grantPendingRevoke: GuildBankGrant | null;
  selectedItem: GuildBankItem | null;
  dialogError: string;
  loading: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });

const emit = defineEmits<{
  confirm: [];
  close: [];
}>();
</script>

<template>
  <ConfirmDialog
    class="reading-theme"
    v-model:open="open"
    title="Отменить выдачу"
    confirm-label="Отменить выдачу"
    confirm-variant="destructive"
    :loading="loading"
    @confirm="emit('confirm')"
    @update:open="(value) => { if (!value) emit('close'); }"
  >
    <template #description>
      <template v-if="grantPendingRevoke && selectedItem">
        <p>
          Отменить выдачу предмета
          <span class="font-medium text-foreground">«{{ selectedItem.name }}»</span>
          персонажу
          <span class="font-medium text-foreground">{{
            grantPendingRevoke.received_by_character?.name
              ?? `Персонаж #${grantPendingRevoke.received_by_character_id}`
          }}</span>?
        </p>
        <p v-if="selectedItem.quantity != null" class="mt-2">
          В хранилище вернётся {{ grantPendingRevoke.quantity ?? 1 }} шт.
        </p>
      </template>
      <p v-else>Отменить эту выдачу?</p>
      <p v-if="dialogError" class="mt-2 text-sm text-destructive">{{ dialogError }}</p>
    </template>
  </ConfirmDialog>
</template>
