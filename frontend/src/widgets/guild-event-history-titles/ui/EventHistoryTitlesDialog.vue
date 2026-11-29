<script setup lang="ts">
import { ref, watch } from 'vue';
import { Pencil, Plus, Trash2 } from '@lucide/vue';
import type { EventHistoryTitleForm } from '@/features/guild-event-history-titles';
import type { EventHistoryTitleDto } from '@/shared/api/eventHistoryTitlesApi';
import { Button, Skeleton } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import EventHistoryTitleEditor from './EventHistoryTitleEditor.vue';

const props = defineProps<{
  loading: boolean;
  listError: string;
  formError: string;
  saving: boolean;
  deletingId: number | null;
  sortedTitles: EventHistoryTitleDto[];
  editingId: number | null;
  createFormOpen: boolean;
  dkpEnabled: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });
const form = defineModel<EventHistoryTitleForm>('form', { required: true });
const editForm = defineModel<EventHistoryTitleForm>('editForm', { required: true });
const emit = defineEmits<{
  retry: [];
  openCreate: [];
  cancelCreate: [];
  create: [];
  startEdit: [title: EventHistoryTitleDto];
  saveEdit: [];
  cancelEdit: [];
  delete: [title: EventHistoryTitleDto];
}>();

const confirming = ref<number | null>(null);
const deleteError = ref('');

watch(open, () => {
  confirming.value = null;
});
watch(() => props.deletingId, (id, previous) => {
  if (id !== null || previous === null) return;
  deleteError.value = props.formError;
  if (!deleteError.value) confirming.value = null;
});

function askDelete(title: EventHistoryTitleDto) {
  deleteError.value = '';
  confirming.value = title.id;
}

function startCreate() {
  confirming.value = null;
  emit('openCreate');
}

function startEdit(title: EventHistoryTitleDto) {
  confirming.value = null;
  emit('startEdit', title);
}
</script>

<template>
  <TitledModal
    :open="open"
    title="Виды событий"
    subtitle="Удалить можно только вид без записей в истории событий."
    size="medium"
    :busy="saving || deletingId !== null"
    @close="open = false"
  >
    <div class="grid min-w-0 gap-4">
      <EventHistoryTitleEditor
        v-if="createFormOpen"
        v-model="form"
        :dkp-enabled="dkpEnabled"
        :busy="saving"
        :error="formError"
        @cancel="emit('cancelCreate')"
        @save="emit('create')"
      />
      <Button
        v-else-if="!listError && editingId === null && confirming === null"
        class="justify-self-start"
        :disabled="loading || deletingId !== null"
        @click="startCreate"
      >
        <Plus aria-hidden="true" />
        Добавить вид
      </Button>
      <div v-if="loading" role="status" class="grid gap-3">
        <span class="sr-only">Загрузка видов событий…</span>
        <Skeleton v-for="i in 3" :key="i" class="h-10 w-full" />
      </div>
      <div v-else-if="listError" class="grid justify-items-center gap-3 py-4">
        <p role="alert" class="text-sm text-destructive">{{ listError }}</p>
        <Button variant="outline" @click="emit('retry')">Повторить</Button>
      </div>
      <p v-else-if="!sortedTitles.length" class="py-4 text-sm text-muted-foreground">Пока нет видов событий.</p>
      <ul v-else aria-label="Виды событий" class="divide-y overflow-hidden rounded-xl border">
        <li v-for="title in sortedTitles" :key="title.id" class="grid min-w-0 gap-3 p-3">
          <EventHistoryTitleEditor
            v-if="editingId === title.id"
            v-model="editForm"
            editing
            :dkp-enabled="dkpEnabled"
            :busy="saving"
            :error="formError"
            @cancel="emit('cancelEdit')"
            @save="emit('saveEdit')"
          />
          <template v-else>
            <div class="flex items-center justify-between gap-2">
              <div class="grid min-w-0 gap-1">
                <p class="text-sm font-semibold wrap-anywhere">{{ title.name }}</p>
                <p class="text-xs text-muted-foreground">Записей в истории · {{ title.histories_count ?? 0 }}</p>
                <p v-if="dkpEnabled" class="text-xs text-muted-foreground">
                  {{ title.distribute_dkp_to_participants ? 'ДКП распределяются по участникам' : 'Очки ДКП · ' + (title.dkp_base_points ?? '—') }}
                </p>
              </div>
              <div v-if="!createFormOpen && editingId === null && confirming === null" class="flex shrink-0 gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  :aria-label="'Изменить вид «' + title.name + '»'"
                  title="Изменить"
                  @click="startEdit(title)"
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  class="hover:text-destructive"
                  :aria-label="'Удалить вид «' + title.name + '»'"
                  :title="title.histories_count ? 'Вид используется в истории событий' : 'Удалить'"
                  :disabled="(title.histories_count ?? 0) > 0"
                  @click="askDelete(title)"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div v-if="confirming === title.id" class="grid gap-3 rounded-lg border bg-muted/25 p-3">
              <p class="text-sm wrap-anywhere">Удалить вид «{{ title.name }}»?</p>
              <p v-if="deleteError" role="alert" class="text-sm text-destructive">{{ deleteError }}</p>
              <div class="flex flex-wrap justify-end gap-2">
                <Button variant="outline" :disabled="deletingId !== null" @click="confirming = null">Отмена</Button>
                <Button variant="destructive" :disabled="deletingId !== null" @click="emit('delete', title)">Удалить</Button>
              </div>
            </div>
          </template>
        </li>
      </ul>
    </div>
  </TitledModal>
</template>
