<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { Pencil } from '@lucide/vue';
import type { ApiError } from '@/shared/api/errors';
import { shadowRosterApi } from '@/shared/api/shadowRosterApi';
import { Button, Input, Label } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{
  guildId: number;
  characterId: number;
  name: string;
}>();
const emit = defineEmits<{ renamed: [name: string] }>();
const fieldId = useId();
const open = ref(false);
const draft = ref('');
const saving = ref(false);
const duplicate = ref(false);
const error = ref('');
const canSave = computed(() => !saving.value && !!draft.value.trim() && draft.value.trim() !== props.name);

watch(draft, () => {
  duplicate.value = false;
  error.value = '';
});

function edit() {
  draft.value = props.name;
  duplicate.value = false;
  error.value = '';
  open.value = true;
}

async function save() {
  if (!canSave.value) return;
  saving.value = true;
  error.value = '';
  try {
    const updated = await shadowRosterApi.save(props.guildId, {
      name: draft.value.trim(),
      allow_duplicate: duplicate.value || undefined,
    }, props.characterId);
    emit('renamed', updated.name);
    open.value = false;
  } catch (cause) {
    if ((cause as ApiError).errors?.allow_duplicate) {
      duplicate.value = true;
      error.value = 'В составе уже есть участник с таким ником. Сохранить этот ник и для данного персонажа?';
    } else {
      error.value = cause instanceof Error ? cause.message : 'Не удалось изменить ник.';
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Button type="button" variant="ghost" size="sm" @click="edit">
    <Pencil aria-hidden="true" />
    Изменить ник
  </Button>
  <TitledModal :open="open" title="Изменить ник" size="compact" :busy="saving" @close="open = false">
    <form class="grid gap-4" @submit.prevent="save">
      <div class="grid gap-2">
        <Label :for="fieldId">Ник персонажа</Label>
        <Input :id="fieldId" v-model="draft" maxlength="255" autocomplete="off" required :disabled="saving" />
      </div>
      <p v-if="error" role="alert" class="text-sm" :class="duplicate ? 'text-foreground' : 'text-destructive'">
        {{ error }}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" :disabled="saving" @click="open = false">Отмена</Button>
        <Button type="submit" :disabled="!canSave">
          {{ duplicate ? 'Сохранить совпадающий ник' : 'Сохранить' }}
        </Button>
      </div>
    </form>
  </TitledModal>
</template>
