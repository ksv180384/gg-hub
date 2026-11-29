<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { X } from '@lucide/vue';
import { tagsApi, type Tag } from '@/shared/api/tagsApi';
import { Button } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import TagAddCombobox from '@/shared/ui/tag-add-combobox/TagAddCombobox.vue';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{
  assigned: Tag[];
  disabled: boolean;
}>();
const selected = defineModel<number[]>({ required: true });
const auth = useAuthStore();
const tags = ref<Tag[]>([]);
const loading = ref(true);
const failed = ref(false);
const pending = ref<Tag | null>(null);
const deleting = ref(false);
const deleteError = ref('');
const selectedTags = computed(() => {
  const byId = new Map([...props.assigned, ...tags.value].map(tag => [tag.id, tag]));
  return selected.value.map(id => byId.get(id)).filter((tag): tag is Tag => !!tag);
});

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    tags.value = await tagsApi.getTags(false);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

function canDelete(tag: Tag) {
  return auth.user != null && Number(tag.used_by_user_id) === auth.user.id;
}

function confirmTag(tag: Tag) {
  deleteError.value = '';
  pending.value = tag;
}

async function deleteTag() {
  const tag = pending.value;
  if (!tag || deleting.value || !canDelete(tag)) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await tagsApi.deleteTag(tag.id);
    tags.value = tags.value.filter(item => item.id !== tag.id);
    selected.value = selected.value.filter(id => id !== tag.id);
    pending.value = null;
  } catch (cause) {
    deleteError.value = cause instanceof Error ? cause.message : 'Не удалось удалить тег.';
  } finally {
    deleting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="grid min-w-0 gap-2.5">
    <TagAddCombobox
      v-model:all-tags="tags"
      v-model:selected-tag-ids="selected"
      input-id="character-tag"
      label="Теги"
      placeholder="Найти или создать тег"
      content-class="reading-theme"
      :disabled="disabled || loading || failed"
      :can-delete-tag="canDelete"
      @delete-tag="confirmTag"
    />
    <div v-if="failed" class="flex flex-wrap items-center gap-2">
      <span role="alert" class="text-sm text-destructive">Не удалось загрузить теги.</span>
      <Button variant="outline" size="sm" :disabled="disabled" @click="load">Повторить</Button>
    </div>
    <ul v-if="selectedTags.length" aria-label="Выбранные теги" class="flex flex-wrap gap-1.5">
      <li v-for="tag in selectedTags" :key="tag.id" class="max-w-full">
        <Button
          variant="outline"
          size="sm"
          :aria-label="`Убрать тег «${tag.name}»`"
          :disabled="disabled"
          class="h-auto min-h-7 max-w-full gap-1.5 rounded-full bg-muted/35 px-2.5 py-1 text-xs font-medium whitespace-normal wrap-anywhere"
          @click="selected = selected.filter(id => id !== tag.id)"
        >
          {{ tag.name }}
          <X class="size-3" aria-hidden="true" />
        </Button>
      </li>
    </ul>
  </div>
  <ConfirmDialog
    :open="!!pending"
    :title="`Удалить тег «${pending?.name ?? ''}»?`"
    confirm-label="Удалить тег"
    :loading="deleting"
    class="reading-theme"
    @update:open="!$event && !deleting && (pending = null)"
    @confirm="deleteTag"
  >
    <template #description>
      Тег будет удалён у всех персонажей и гильдий, которым он назначен.
      <span v-if="deleteError" role="alert" class="mt-2 block text-destructive">{{ deleteError }}</span>
    </template>
  </ConfirmDialog>
</template>
