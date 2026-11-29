<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckboxIndicator, CheckboxRoot } from 'radix-vue';
import { Check } from '@lucide/vue';
import type { ConstantPartyStorageItem } from '@/shared/api/constantPartiesApi';
import { Button, Input, Label, Spinner } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{
  item: ConstantPartyStorageItem | null;
  saving: boolean;
  error: string | null;
}>();
const emit = defineEmits<{
  close: [];
  save: [payload: { name: string; quantity: number | null }];
}>();
const name = ref(props.item?.name ?? '');
const quantity = ref(String(props.item ? props.item.quantity ?? 0 : 1));
const unlimited = ref(props.item?.quantity === null);
const validQuantity = computed(() => {
  const amount = Number(quantity.value);
  return quantity.value !== '' && Number.isInteger(amount) && amount >= 0 && amount <= 1_000_000_000;
});
const canSave = computed(() => !props.saving && !!name.value.trim() && (unlimited.value || validQuantity.value));

function submit() {
  if (canSave.value) emit('save', { name: name.value.trim(), quantity: unlimited.value ? null : Number(quantity.value) });
}
</script>

<template>
  <TitledModal open :title="item ? 'Редактировать предмет' : 'Добавить предмет'" size="compact" :busy="saving" @close="emit('close')">
    <form id="party-item-form" @submit.prevent="submit">
      <fieldset :disabled="saving" class="grid gap-4">
        <div class="grid gap-2">
          <Label for="party-item-name">Название</Label>
          <Input id="party-item-name" v-model="name" maxlength="255" required />
        </div>
        <div class="grid gap-2">
          <Label for="party-item-quantity">{{ item ? 'Остаток' : 'Начальный остаток' }}</Label>
          <Input id="party-item-quantity" v-model="quantity" type="number" min="0" max="1000000000" step="1" :disabled="unlimited" required />
          <p v-if="!unlimited && !validQuantity" class="text-xs text-destructive">Укажите целое число от 0 до 1 000 000 000.</p>
        </div>
        <div class="flex items-center gap-2">
          <CheckboxRoot
            id="party-item-unlimited"
            v-model:checked="unlimited"
            class="grid size-5 place-items-center rounded border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
          >
            <CheckboxIndicator class="flex"><Check class="size-4" aria-hidden="true" /></CheckboxIndicator>
          </CheckboxRoot>
          <Label for="party-item-unlimited">Без ограничения</Label>
        </div>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" :disabled="saving" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="party-item-form" :disabled="!canSave">
        <Spinner v-if="saving" />
        {{ item ? 'Сохранить' : 'Добавить' }}
      </Button>
    </template>
  </TitledModal>
</template>
