<script setup lang="ts">
import { computed } from 'vue';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle } from 'radix-vue';
import { Button, Input, Label, SearchableSelect, type SearchableSelectOption } from '@/shared/ui';
import { MAX_BANK_QUANTITY, type GuildBankGrantForm } from '@/features/guild-bank';
import type { GuildBankItem } from '@/shared/api/guildBankApi';

const props = defineProps<{
  selectedItem: GuildBankItem | null;
  dkpEnabled: boolean;
  memberOptions: SearchableSelectOption[];
  rosterLoading: boolean;
  rosterError: string;
  formError: string;
  saving: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });
const form = defineModel<GuildBankGrantForm>('form', { required: true });

const charge = computed(() => {
  const quantity = Number(form.value.quantity);
  if (!props.dkpEnabled || props.selectedItem?.dkp_cost == null || !Number.isSafeInteger(quantity) || quantity < 1) {
    return null;
  }
  const total = quantity * props.selectedItem.dkp_cost;
  return Number.isSafeInteger(total) ? total : null;
});

const emit = defineEmits<{
  save: [];
}>();
</script>

<template>
  <ResponsiveModal
    class="reading-theme"
    v-model:open="open"
    size="medium"
    flush
    :dismissible="!saving"
    :aria-describedby="undefined"
  >
    <div class="border-b border-border px-4 py-3">
      <DialogTitle class="text-base font-semibold">Выдать предмет</DialogTitle>
      <div v-if="selectedItem" class="text-xs text-muted-foreground mt-0.5">{{ selectedItem.name }}</div>
    </div>
    <div class="space-y-4 px-4 py-4">
      <div class="space-y-2">
        <Label for="grant-received">Персонаж *</Label>

        <SearchableSelect
          trigger-id="grant-received"
          :model-value="form.received_by_character_id || null"
          :options="memberOptions"
          :loading="rosterLoading"
          :disabled="saving"
          placeholder="Выберите персонажа"
          search-placeholder="Поиск по имени"
          content-class="reading-theme"
          @update:model-value="form.received_by_character_id = String($event ?? '')"
        />
        <p v-if="rosterError" role="alert" class="text-sm text-destructive">{{ rosterError }}</p>
      </div>
      <div class="space-y-2">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <Label for="grant-quantity">Количество *</Label>
          <span v-if="selectedItem?.quantity != null" id="grant-stock" class="text-xs text-muted-foreground">
            В наличии {{ selectedItem.quantity.toLocaleString('ru-RU') }} шт.
          </span>
        </div>
        <Input
          id="grant-quantity"
          v-model="form.quantity"
          type="number"
          inputmode="numeric"
          min="1"
          step="1"
          :max="selectedItem?.quantity ?? MAX_BANK_QUANTITY"
          :disabled="saving"
          :aria-describedby="selectedItem?.quantity != null ? 'grant-stock' : undefined"
        />
        <p v-if="charge != null" class="text-sm text-muted-foreground">
          К списанию <strong class="font-medium text-foreground">{{ charge.toLocaleString('ru-RU') }} ДКП</strong>
        </p>
      </div>
      <div class="space-y-2">
        <Label for="grant-reason">За что</Label>
        <textarea
          id="grant-reason"
          v-model="form.reason"
          rows="3"
          class="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          placeholder="Необязательно"
        />
      </div>
      <p v-if="formError" role="alert" class="text-sm text-destructive">{{ formError }}</p>
    </div>
    <div class="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
      <Button variant="outline" :disabled="saving" @click="open = false">Отмена</Button>
      <Button :disabled="saving" @click="emit('save')">{{ saving ? 'Выдача…' : 'Выдать' }}</Button>
    </div>
  </ResponsiveModal>
</template>
