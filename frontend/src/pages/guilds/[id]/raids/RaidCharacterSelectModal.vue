<script setup lang="ts">
import { ref, watch } from 'vue';
import { Avatar, Button } from '@/shared/ui';
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{
  open: boolean;
  raidName: string;
  characters: { id: number; name: string; avatar_url?: string | null }[];
  submitting?: boolean;
  error?: string | null;
}>();
const emit = defineEmits<{ close: []; select: [characterId: number] }>();
const selected = ref<number | null>(null);
watch(() => props.open, () => {
  selected.value = props.characters.length === 1 ? props.characters[0]!.id : null;
}, { immediate: true });
</script>

<template>
  <TitledModal
    :open="open"
    title="Заявка в рейд"
    :subtitle="raidName"
    size="compact"
    :busy="submitting"
    @close="emit('close')"
  >
    <HistoryRetentionNote kind="raidApplications" class="mb-3" />
    <fieldset class="grid gap-2" :disabled="submitting">
      <legend class="mb-3 text-sm font-semibold">От имени персонажа</legend>
      <label
        v-for="character in characters"
        :key="character.id"
        class="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 hover:bg-muted/50 has-checked:border-foreground/50 has-checked:bg-muted"
      >
        <Avatar
          class="size-8 shrink-0"
          :src="character.avatar_url || undefined"
          :fallback="character.name.slice(0, 2)"
          alt=""
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{{ character.name }}</span>
        <input v-model="selected" type="radio" name="application-character" :value="character.id" class="size-4 accent-primary" />
      </label>
    </fieldset>
    <p v-if="error" role="alert" class="mt-3 text-sm text-destructive">{{ error }}</p>
    <template #footer>
      <Button variant="outline" :disabled="submitting" @click="emit('close')">Отмена</Button>
      <Button :disabled="selected == null || submitting" @click="selected != null && emit('select', selected)">
        {{ submitting ? 'Отправка…' : 'Отправить заявку' }}
      </Button>
    </template>
  </TitledModal>
</template>
