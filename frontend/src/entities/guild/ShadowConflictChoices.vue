<script setup lang="ts">
import { useId } from 'vue';
import type { MergeConflict } from '@/shared/api/shadowRosterApi';

defineProps<{ conflicts: Record<string, MergeConflict> }>();
const choices = defineModel<Record<string, 'shadow' | 'target'>>({ required: true });
const group = useId();

function choose(key: string, side: 'shadow' | 'target') {
  choices.value = { ...choices.value, [key]: side };
}
</script>

<template>
  <fieldset
    v-for="(conflict, key) in conflicts"
    :key="key"
    class="grid gap-2"
  >
    <legend class="font-medium">{{ conflict.label }}</legend>
    <label class="flex items-start gap-2 text-sm">
      <input
        type="radio"
        :name="group + key"
        :checked="choices[key] === 'shadow'"
        @change="choose(key, 'shadow')"
      >
      Из теневой карточки · {{ conflict.shadow }}
    </label>
    <label class="flex items-start gap-2 text-sm">
      <input
        type="radio"
        :name="group + key"
        :checked="choices[key] === 'target'"
        @change="choose(key, 'target')"
      >
      Из карточки игрока · {{ conflict.target }}
    </label>
  </fieldset>
</template>
