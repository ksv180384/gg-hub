<script setup lang="ts">
import ModalHeading from '@/shared/ui/modal/ModalHeading.vue';
import { Download, FileSpreadsheet, Upload } from '@lucide/vue';
import { computed, ref, useId, watch } from 'vue';
import { Button, Label, ResponsiveModal, Select } from '@/shared/ui';
import {
  shadowRosterApi,
  type ImportChoice,
  type ImportPreview,
  type ImportResult,
  type PreviewRow,
} from '@/shared/api/shadowRosterApi';
import { readGuildRosterFile, type ImportRow } from '@/shared/lib/readGuildRosterWorkbook';
import type { ApiError } from '@/shared/api/errors';

const open = defineModel<boolean>('open', { default: false });
const inputId = useId();
const dragDepth = ref(0);
const filename = ref('');
const props = defineProps<{ guildId: number }>();
const emit = defineEmits<{ applied: [] }>();
const rows = ref<ImportRow[]>([]);
const preview = ref<ImportPreview | null>(null);
const result = ref<ImportResult | null>(null);
const choices = ref<Record<number, string>>({});
const report = ref<PreviewRow[]>([]);
const byLine = computed(() => new Map(rows.value.map(row => [row.line, row])));
const stale = ref(false);
const busy = ref(false);
const error = ref('');
const labels: Record<PreviewRow['status'], string> = {
  new: 'Новая карточка',
  id: 'Найден по ID',
  match: 'Совпадает ник',
  ambiguous: 'Несколько совпадений',
  duplicate: 'Повтор в файле',
  error: 'Ошибка',
};

function rowOptions(row: PreviewRow) {
  const options = [{ value: 'skip', label: 'Пропустить' }];
  if (!row.has_id && !row.error) options.push({ value: 'create', label: 'Добавить отдельного участника' });
  for (const candidate of row.candidates) {
    const account = candidate.is_shadow ? 'Без аккаунта' : 'С аккаунтом';
    options.push({
      value: String(candidate.character_id),
      label: `Обновить ${candidate.name} · ID ${candidate.member_id} · ${account}`,
    });
  }
  return options;
}

async function updatePreview() {
  const data = await shadowRosterApi.preview(props.guildId, rows.value);
  preview.value = data;
  choices.value = Object.fromEntries(data.rows.map(row => {
    let action = 'skip';
    if (row.status === 'new') action = 'create';
    if (row.status === 'id') action = String(row.candidates[0]!.character_id);
    return [row.line, action];
  }));
  stale.value = false;
}

async function refresh() {
  busy.value = true;
  error.value = '';
  try {
    await updatePreview();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось обновить предпросмотр.';
  } finally {
    busy.value = false;
  }
}

function resetImport() {
  rows.value = [];
  choices.value = {};
  report.value = [];
  preview.value = null;
  result.value = null;
  stale.value = false;
  error.value = '';
  filename.value = '';
  dragDepth.value = 0;
}

watch(open, (visible) => {
  if (visible) resetImport();
});

function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  void readFiles(files);
}

function enterDropZone(event: DragEvent) {
  if (!busy.value && event.dataTransfer?.types.includes('Files')) dragDepth.value++;
}

function dropFiles(event: DragEvent) {
  dragDepth.value = 0;
  void readFiles(Array.from(event.dataTransfer?.files ?? []));
}

async function readFiles(files: File[]) {
  if (busy.value || !files.length) return;
  resetImport();
  if (files.length !== 1) {
    error.value = 'Выберите один файл Excel за раз.';
    return;
  }
  const file = files[0]!;
  filename.value = file.name;
  busy.value = true;
  try {
    rows.value = await readGuildRosterFile(file);
    await updatePreview();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось прочитать файл.';
  } finally {
    busy.value = false;
  }
}

async function apply() {
  const data = preview.value;
  if (!data || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const decisions = data.rows.map((row): ImportChoice => {
      const option = choices.value[row.line];
      if (!option || option === 'skip') return { line: row.line, action: 'skip' };
      if (option === 'create') return { line: row.line, action: 'create' };
      return { line: row.line, action: 'update', character_id: Number(option) };
    });
    result.value = await shadowRosterApi.apply(props.guildId, rows.value, data.revision, data.operation_id, decisions);
    report.value = data.rows.filter(row => row.error);
    preview.value = null;
    emit('applied');
  } catch (e) {
    stale.value = (e as ApiError).status === 409;
    error.value = e instanceof Error ? e.message : 'Не удалось применить импорт.';
  } finally {
    busy.value = false;
  }
}

async function downloadTemplate() {
  error.value = '';
  try {
    const { exportGuildRosterToXlsx } = await import('@/shared/lib/guildRosterXlsx');
    await exportGuildRosterToXlsx({ guildName: 'Шаблон', members: [] });
  } catch {
    error.value = 'Не удалось скачать шаблон.';
  }
}
</script>

<template>
  <ResponsiveModal
    v-model:open="open"
    class="reading-theme"
    :size="preview ? 'wide' : 'medium'"
    :dismissible="!busy"
    @dragover.prevent
    @drop.prevent
  >
    <template #trigger>
      <Button variant="outline" class="h-11 rounded-lg px-3 sm:px-4">
        <FileSpreadsheet aria-hidden="true" />
        Импорт из Excel
      </Button>
    </template>
    <ModalHeading
      title="Импорт из Excel"
      description="Загрузите состав гильдии. Перед добавлением теневых персонажей вы сможете проверить каждую строку."
      :busy="busy"
    >
      <template #icon>
        <FileSpreadsheet class="size-5" aria-hidden="true" />
      </template>
    </ModalHeading>

    <div class="mt-5 space-y-4">
      <label
        :for="inputId"
        class="relative flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-colors focus-within:ring-2 focus-within:ring-ring"
        :class="[
          dragDepth > 0 ? 'border-primary bg-primary/10' : 'border-border bg-muted/25 hover:border-primary/60',
          busy ? 'opacity-60' : 'cursor-pointer',
        ]"
        @dragenter.prevent="enterDropZone"
        @dragleave.prevent="dragDepth = Math.max(0, dragDepth - 1)"
        @dragover.prevent
        @drop.stop.prevent="dropFiles"
      >
        <input
          :id="inputId"
          type="file"
          accept=".xlsx"
          aria-label="Выбрать файл Excel"
          class="sr-only"
          :disabled="busy"
          @change="chooseFile"
        />
        <Upload class="size-6 text-primary" aria-hidden="true" />
        <span class="max-w-full break-words text-sm font-semibold">
          {{ dragDepth > 0 ? 'Отпустите файл здесь' : filename || 'Перетащите файл или нажмите для выбора' }}
        </span>
        <span class="text-xs text-muted-foreground">.xlsx · до 5 МБ · до 500 строк</span>
      </label>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-muted-foreground">Для начала достаточно колонки «Имя» или «Ник».</p>
        <Button size="sm" variant="outline" @click="downloadTemplate">
          <Download aria-hidden="true" />
          Скачать шаблон
        </Button>
      </div>
      <template v-if="preview">
        <p class="text-sm text-muted-foreground">
          В выбранных строках можно обновить ник, классы и теги гильдии теневого персонажа.
          Пустые ячейки классов и тегов очищают эти поля. Роли и общие теги из файла пропускаются.
        </p>
        <p class="text-sm">
          {{ preview.can_edit_owned_tags ? 'У участников с аккаунтом можно обновить только теги гильдии.' : 'Строки участников с аккаунтом будут пропущены.' }}
        </p>
        <div class="max-h-96 overflow-auto">
          <table class="w-full text-left text-sm">
            <thead>
              <tr>
                <th class="p-2">Строка</th>
                <th class="p-2">Данные из файла</th>
                <th class="p-2">Результат проверки</th>
                <th class="p-2">Действие</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in preview.rows" :key="row.line" class="border-t">
                <td class="p-2">{{ row.line }}</td>
                <td class="p-2">
                  <div class="font-medium">{{ row.values.name || '—' }}</div>
                  <div v-if="byLine.get(row.line)?.classes !== undefined" class="text-xs text-muted-foreground">
                    Классы · {{ byLine.get(row.line)?.classes || 'пусто' }}
                  </div>
                  <div v-if="byLine.get(row.line)?.guild_tags !== undefined" class="text-xs text-muted-foreground">
                    Теги гильдии · {{ byLine.get(row.line)?.guild_tags || 'пусто' }}
                  </div>
                </td>
                <td class="p-2" :class="{ 'text-destructive': row.error }">{{ row.error || labels[row.status] }}</td>
                <td class="min-w-52 p-2">
                  <Label :for="inputId + '-action-' + row.line" class="sr-only">Действие для строки {{ row.line }}</Label>
                  <Select
                    :id="inputId + '-action-' + row.line"
                    :model-value="choices[row.line] ?? 'skip'"
                    :options="rowOptions(row)"
                    :disabled="busy || row.status === 'error'"
                    trigger-class="h-10 rounded-lg"
                    content-class="reading-theme max-w-[calc(100vw-2rem)]"
                    @update:model-value="choices[row.line] = $event"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Button v-if="stale" type="button" :disabled="busy" @click="refresh">Обновить предпросмотр</Button>
        <Button v-else type="button" :disabled="busy" @click="apply">Применить импорт</Button>
      </template>
      <p v-if="busy" role="status">Обработка…</p>
      <p v-if="result" role="status">Добавлено {{ result.created }}, обновлено {{ result.updated }}, пропущено {{ result.skipped }}.</p>
      <ul v-if="result && report.length" class="text-sm text-muted-foreground">
        <li v-for="row in report" :key="row.line">Строка {{ row.line }} · {{ row.error }}</li>
      </ul>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <div v-if="result" class="flex justify-end border-t pt-4">
        <Button @click="open = false">Готово</Button>
      </div>
    </div>
  </ResponsiveModal>
</template>
