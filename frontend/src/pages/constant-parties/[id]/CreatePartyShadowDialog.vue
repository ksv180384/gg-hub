<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { gamesApi } from '@/shared/api/gamesApi';
import { partyShadowApi } from '@/shared/api/partyShadowApi';
import type { ConstantParty } from '@/shared/api/constantPartiesApi';
import { Button, Input, Label, MultiSelect, type MultiSelectOption } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{ party: ConstantParty }>();
const emit = defineEmits<{ close: []; created: [memberId: number] }>();
const name = ref('');
const selected = ref<(number | string)[]>([]);
const classes = ref<MultiSelectOption[]>([]);
const cap = ref(1);
const busy = ref(false);
const error = ref('');

onMounted(async () => {
  try {
    const [game, catalog] = await Promise.all([
      gamesApi.getGame(props.party.game_id),
      gamesApi.getGameClasses(props.party.game_id),
    ]);
    cap.value = game.max_classes_per_character ?? 1;
    classes.value = catalog.map(option => ({ value: option.id, label: option.name_ru || option.name }));
  } catch {
    error.value = 'Классы не загрузились. Можно добавить участника по нику.';
  }
});

async function save() {
  if (busy.value || !name.value.trim()) return;
  busy.value = true;
  error.value = '';
  try {
    const member = await partyShadowApi.create(props.party.id, name.value.trim(), selected.value.map(Number));
    emit('created', member.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось добавить участника.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TitledModal
    open
    title="Добавить персонажа без аккаунта"
    :subtitle="party.server?.name"
    :busy="busy"
    @close="emit('close')"
  >
    <form class="grid gap-4" @submit.prevent="save">
      <div class="grid gap-2">
        <Label for="party-shadow-name">Ник персонажа</Label>
        <Input id="party-shadow-name" v-model="name" maxlength="255" required autocomplete="off" />
      </div>
      <div v-if="classes.length" class="grid gap-2">
        <Label for="party-shadow-classes">Классы (необязательно)</Label>
        <MultiSelect
          v-model="selected"
          trigger-id="party-shadow-classes"
          :options="classes"
          :max-selected="cap"
          placeholder="Выберите классы"
        />
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button type="submit" :disabled="busy || !name.trim()">Добавить в состав</Button>
    </form>
  </TitledModal>
</template>
