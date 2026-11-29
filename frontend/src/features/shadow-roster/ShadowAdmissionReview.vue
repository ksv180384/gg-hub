<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ShadowConflictChoices from '@/entities/guild/ShadowConflictChoices.vue';
import { shadowRosterApi, type MergeConflict } from '@/shared/api/shadowRosterApi';
import type { ShadowAdmissionSelection } from '@/shared/api/guildsApi';

const props = defineProps<{ guildId: number; characterId: number }>();
const selection = defineModel<ShadowAdmissionSelection | null>({ required: true });
const conflicts = ref<Record<string, MergeConflict>>({});
const choices = ref<Record<string, 'shadow' | 'target'>>({});
const version = ref('');
const error = ref('');
const complete = computed(() => Object.keys(conflicts.value).every(key => choices.value[key]));

watch([version, choices, complete], () => {
  selection.value = version.value && complete.value ? {
    shadow_character_id: props.characterId,
    conflicts_version: version.value,
    resolutions: choices.value,
  } : null;
});

watch(() => [props.guildId, props.characterId] as const, async ([guild, id], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  selection.value = null;
  version.value = '';
  choices.value = {};
  conflicts.value = {};
  error.value = '';
  try {
    const review = await shadowRosterApi.link(guild, id);
    if (active) {
      conflicts.value = review.conflicts;
      version.value = review.conflicts_version;
    }
  } catch (cause) {
    if (active) error.value = cause instanceof Error ? cause.message : 'Не удалось проверить выбранную карточку.';
  }
}, { immediate: true });
</script>

<template>
  <div class="grid gap-2">
    <p class="text-sm">Для переноса выбрана карточка состава №{{ characterId }}.</p>
    <ShadowConflictChoices v-model="choices" :conflicts="conflicts" />
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </div>
</template>
