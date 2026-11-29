<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Tags, Trash2 } from '@lucide/vue';
import { Button, TagToggleBadge } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import { tagsApi, type Tag } from '@/shared/api/tagsApi';
import { useAuthStore } from '@/stores/auth';
import GuildCreationSection from './GuildCreationSection.vue';

defineProps<{
  disabled: boolean;
  error?: string;
}>();

const selected = defineModel<number[]>({ required: true });
const auth = useAuthStore();
const tags = ref<Tag[]>([]);
const loading = ref(true);
const loadError = ref('');
const pending = ref<Tag | null>(null);
const deleting = ref(false);
const deleteError = ref('');

async function loadTags() {
  loading.value = true;
  loadError.value = '';
  try {
    tags.value = await tagsApi.getTags(false);
  } catch {
    loadError.value = 'Не удалось загрузить теги.';
  } finally {
    loading.value = false;
  }
}

function toggle(id: number) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter(tagId => tagId !== id)
    : [...selected.value, id];
}

function confirmDeletion(tag: Tag) {
  deleteError.value = '';
  pending.value = tag;
}

async function deleteTag() {
  const tag = pending.value;
  if (!tag || deleting.value) return;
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

onMounted(loadTags);
</script>

<template>
  <GuildCreationSection
    v-if="tags.length || loading || loadError || error"
    title="Теги"
    :icon="Tags"
    hint="Необязательно"
    class="border-t"
  >
    <div class="grid min-w-0 content-start gap-2">
      <p v-if="loading" role="status" class="text-sm text-muted-foreground">Загрузка тегов…</p>
      <div v-else-if="loadError" class="flex flex-wrap items-center gap-2">
        <p role="alert" class="text-sm text-destructive">{{ loadError }}</p>
        <Button variant="outline" size="sm" @click="loadTags">Повторить</Button>
      </div>
      <ul v-else aria-label="Теги гильдии" class="flex flex-wrap gap-2">
        <li v-for="tag in tags" :key="tag.id" class="inline-flex max-w-full items-center gap-1">
          <TagToggleBadge
            :label="tag.name"
            :selected="selected.includes(tag.id)"
            :disabled="disabled"
            class="min-w-0 [&>span]:min-h-8 [&>span]:rounded-full [&>span]:wrap-anywhere"
            @toggle="toggle(tag.id)"
          />
          <Button
            v-if="auth.user && tag.created_by_user_id != null && Number(tag.created_by_user_id) === auth.user.id"
            variant="ghost"
            size="icon"
            :disabled="disabled"
            :aria-label="`Удалить тег «${tag.name}»`"
            title="Удалить тег"
            class="shrink-0 hover:text-destructive"
            @click="confirmDeletion(tag)"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </li>
      </ul>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </div>
  </GuildCreationSection>

  <ConfirmDialog
    :open="!!pending"
    :title="`Удалить тег «${pending?.name ?? ''}»?`"
    confirm-label="Удалить"
    :loading="deleting"
    class="reading-theme"
    @update:open="open => { if (!open) pending = null }"
    @confirm="deleteTag"
  >
    <template #description>
      Тег исчезнет из всех персонажей и гильдий. Это действие нельзя отменить.
      <span v-if="deleteError" role="alert" class="mt-2 block text-destructive">{{ deleteError }}</span>
    </template>
  </ConfirmDialog>
</template>
