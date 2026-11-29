<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle } from 'radix-vue';
import { Button, Label, SearchableSelect, type SearchableSelectOption } from '@/shared/ui';
import type { GuildBankGrantForm } from '@/features/guild-bank';
import type { GuildBankItem } from '@/shared/api/guildBankApi';

defineProps<{
  selectedItem: GuildBankItem | null;
  memberOptions: SearchableSelectOption[];
  rosterLoading: boolean;
  rosterError: string;
  formError: string;
  saving: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });
const form = defineModel<GuildBankGrantForm>('form', { required: true });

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
        <Label for="grant-reason">За что</Label>
        <textarea
          id="grant-reason"
          v-model="form.reason"
          rows="3"
          class="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          placeholder="Необязательно"
        />
      </div>
      <p v-if="formError" class="text-sm text-destructive">{{ formError }}</p>
    </div>
    <div class="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
      <Button variant="outline" :disabled="saving" @click="open = false">Отмена</Button>
      <Button :disabled="saving" @click="emit('save')">{{ saving ? 'Выдача…' : 'Выдать' }}</Button>
    </div>
  </ResponsiveModal>
</template>
