<script setup lang="ts">
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import { computed, ref, watch } from 'vue';
import {
  Button,
  Input,
  Label,
  SearchableSelect,
} from '@/shared/ui';
import type {
  ConstantPartyMember,
  ConstantPartyStorageItem,
} from '@/shared/api/constantPartiesApi';

const props = defineProps<{
  open: boolean;
  saving: boolean;
  error: string | null;
  items: ConstantPartyStorageItem[];
  members: ConstantPartyMember[];
}>();

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void;
  (event: 'save', payload: {
    itemId: number;
    characterId: number;
    quantity: number;
    reason: string | null;
  }): void;
}>();

const itemId = ref<number | null>(null);
const characterId = ref<number | null>(null);
const quantity = ref('1');
const reason = ref('');

const itemOptions = computed(() => props.items.map((item) => ({
  value: item.id,
  label: `${item.name} · остаток: ${item.quantity ?? 'без ограничения'}`,
  disabled: item.quantity === 0,
})));
const memberOptions = computed(() => props.members.map((member) => ({
  value: member.character_id,
  label: member.character?.name ?? 'Персонаж',
})));
const selectedItem = computed(() => props.items.find((item) => item.id === itemId.value) ?? null);
const quantityIsValid = computed(() => {
  const value = Number(quantity.value);
  if (!Number.isInteger(value) || value < 1 || value > 1_000_000_000) return false;
  return selectedItem.value?.quantity === null || value <= (selectedItem.value?.quantity ?? 0);
});
const canSave = computed(() => (
  itemId.value !== null
  && characterId.value !== null
  && quantityIsValid.value
  && !props.saving
));

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    itemId.value = null;
    characterId.value = null;
    quantity.value = '1';
    reason.value = '';
  },
);

function handleOpenChange(open: boolean) {
  if (!open && props.saving) return;
  emit('update:open', open);
}

function save() {
  if (!canSave.value || itemId.value === null || characterId.value === null) return;
  emit('save', {
    itemId: itemId.value,
    characterId: characterId.value,
    quantity: Number(quantity.value),
    reason: reason.value.trim() || null,
  });
}
</script>

<template>
  <TitledModal :open="open" title="Выдать предмет" size="compact" :busy="saving" @close="handleOpenChange(false)">
    <form id="party-grant-form" @submit.prevent="save">
      <fieldset :disabled="saving" class="grid gap-4">
        <div class="space-y-1.5">
          <Label for="party-grant-item">Предмет</Label>
          <SearchableSelect
            trigger-id="party-grant-item"
            content-class="reading-theme"
            v-model="itemId"
            :options="itemOptions"
            placeholder="Выберите предмет"
            search-placeholder="Поиск предмета"
            empty-text="Предметы не найдены"
            aria-label="Предмет"
          />
        </div>

        <div class="space-y-1.5">
          <Label for="party-grant-member">Получатель</Label>
          <SearchableSelect
            trigger-id="party-grant-member"
            content-class="reading-theme"
            v-model="characterId"
            :options="memberOptions"
            placeholder="Выберите персонажа"
            search-placeholder="Поиск персонажа"
            empty-text="Персонажи не найдены"
            aria-label="Получатель"
          />
        </div>

        <div class="space-y-1.5">
          <Label for="constant-party-storage-grant-quantity">
            Количество
          </Label>
          <Input
            id="constant-party-storage-grant-quantity"
            v-model="quantity"
            type="number"
            min="1"
            :max="selectedItem?.quantity ?? 1000000000"
            step="1"
            required
          />
          <p
            v-if="!quantityIsValid && itemId !== null"
            class="text-xs text-destructive"
          >
            Укажите доступное количество предметов.
          </p>
        </div>

        <div class="space-y-1.5">
          <Label for="constant-party-storage-grant-reason">
            Причина
            <span class="font-normal text-muted-foreground">(необязательно)</span>
          </Label>
          <Input
            id="constant-party-storage-grant-reason"
            v-model="reason"
            maxlength="1000"
            placeholder="Например, награда за рейд"
          />
        </div>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" :disabled="saving" @click="handleOpenChange(false)">Отмена</Button>
      <Button type="submit" form="party-grant-form" :disabled="!canSave">
        {{ saving ? 'Выдача…' : 'Выдать' }}
      </Button>
    </template>
  </TitledModal>
</template>
