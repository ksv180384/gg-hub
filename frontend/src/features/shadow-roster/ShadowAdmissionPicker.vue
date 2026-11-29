<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { Label, Select } from '@/shared/ui';
import { guildsApi, type ShadowAdmissionCandidate } from '@/shared/api/guildsApi';

const props = defineProps<{
  guildId: number;
  characterId: number;
  disabled?: boolean;
  contentClass?: string;
  triggerClass?: string;
}>();
const id = useId();
const selection = defineModel<number | null>({ required: true });
const matches = ref<ShadowAdmissionCandidate[]>([]);
const error = ref('');
const options = computed(() => [
  { value: 'none', label: 'Вступить без переноса истории' },
  ...matches.value.map(member => ({
    value: String(member.id),
    label: [member.name, '#' + member.id, member.joined_at, ...member.classes].filter(Boolean).join(' · '),
  })),
]);

watch(() => [props.guildId, props.characterId] as const, async ([guild, character], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  matches.value = [];
  error.value = '';
  selection.value = null;
  if (!guild || !character) return;
  try {
    const result = await guildsApi.getShadowMatches(guild, character);
    if (active) matches.value = result;
  } catch (cause) {
    if (active) error.value = cause instanceof Error ? cause.message : 'Не удалось проверить старый состав.';
  }
}, { immediate: true });
</script>

<template>
  <div v-if="matches.length" class="grid gap-2">
    <Label :for="id">Карточка в прежнем составе</Label>
    <Select
      :id="id"
      :model-value="selection ? String(selection) : 'none'"
      :options="options"
      :disabled="disabled"
      :content-class="contentClass"
      :trigger-class="triggerClass"
      @update:model-value="selection = $event === 'none' ? null : Number($event)"
    />
  </div>
  <p v-if="error" role="status" class="text-sm text-muted-foreground">{{ error }}</p>
</template>
