<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ImagePlus, X } from '@lucide/vue';
import { Button, Input, Label } from '@/shared/ui';
import { cn } from '@/shared/lib/utils';

import type { EventsFormScreenshot } from '../events-form-types';

const MAX_SCREENSHOTS = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const props = defineProps<{ active: boolean }>();

const screenshots = defineModel<EventsFormScreenshot[]>('screenshots', { required: true });

const fileInput = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const error = ref('');

const remainingSlots = computed(() => Math.max(0, MAX_SCREENSHOTS - screenshots.value.length));

function openFileDialog() {
  fileInput.value?.click();
}

function addFiles(files: FileList | File[]) {
  error.value = '';
  const acceptedFiles: File[] = [];
  for (const file of Array.from(files)) {
    if (!file.type.startsWith('image/')) {
      error.value = 'Можно добавлять только изображения.';
    } else if (file.size > MAX_FILE_BYTES) {
      error.value = 'Размер каждого скриншота должен быть не больше 10 МБ.';
    } else if (acceptedFiles.length >= remainingSlots.value) {
      error.value = 'Можно загрузить максимум 5 скриншотов.';
      break;
    } else {
      acceptedFiles.push(file);
    }
  }
  if (!acceptedFiles.length) return;

  screenshots.value.push(
    ...acceptedFiles.map((file) => ({
      title: '',
      file,
      previewUrl: URL.createObjectURL(file),
    }))
  );
}

function addFilesFromClipboard(event: ClipboardEvent) {
  if (!props.active) return;
  const items = Array.from(event.clipboardData?.items ?? []);
  const files = items
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file instanceof File);

  if (!files.length) return;

  event.preventDefault();
  addFiles(files);
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) {
    addFiles(input.files);
  }
  input.value = '';
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  const files = event.dataTransfer?.files;
  if (files) {
    addFiles(files);
  }
}

function removeScreenshot(index: number) {
  const [removed] = screenshots.value.splice(index, 1);
  if (removed?.previewUrl) {
    URL.revokeObjectURL(removed.previewUrl);
  }
}

function previewSrc(shot: EventsFormScreenshot): string {
  return shot.previewUrl || shot.url || '';
}

onBeforeUnmount(() => {
  window.removeEventListener('paste', addFilesFromClipboard);
  screenshots.value.forEach((shot) => {
    if (shot.previewUrl) {
      URL.revokeObjectURL(shot.previewUrl);
    }
  });
});

onMounted(() => {
  window.addEventListener('paste', addFilesFromClipboard);
});
</script>

<template>
  <section class="space-y-4">
    <div class="space-y-1">
      <h2 class="text-lg font-semibold">Скриншоты</h2>
      <p class="text-sm text-muted-foreground">До пяти изображений, не более 10 МБ каждое.</p>
      <HistoryRetentionNote kind="screenshots" />
    </div>
    <button
      type="button"
      :class="cn(
        'flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-primary/35 bg-primary/[0.035] hover:bg-primary/[0.065] px-4 py-6 text-center transition-colors',
        dragging && 'border-primary bg-primary/5',
        remainingSlots <= 0 && 'cursor-not-allowed opacity-60'
      )"
      :disabled="remainingSlots <= 0"
      @click="openFileDialog"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <ImagePlus class="size-5" aria-hidden="true" />
      </span>
      <span class="space-y-1">
        <span class="block text-sm font-semibold">
          Перетащите скриншоты сюда или выберите файлы
        </span>
        <span class="block text-sm text-muted-foreground">
          Можно также вставить изображение из буфера обмена.
        </span>
      </span>
    </button>

    <input
      ref="fileInput"
      class="hidden"
      type="file"
      accept="image/*"
      multiple
      @change="onFileChange"
    >

    <p v-if="error" role="alert" class="text-sm text-destructive">
      {{ error }}
    </p>

    <div v-if="screenshots.length" class="grid gap-3 md:grid-cols-2">
      <div
        v-for="(shot, index) in screenshots"
        :key="shot.previewUrl || shot.url || index"
        class="min-w-0 overflow-hidden rounded-xl border bg-card"
      >
        <div class="relative aspect-video bg-muted">
          <img
            v-if="previewSrc(shot)"
            :src="previewSrc(shot)"
            :alt="shot.title || shot.file?.name || `Скриншот ${index + 1}`"
            class="h-full w-full object-cover"
          >
          <div v-else class="flex h-full w-full items-center justify-center text-muted-foreground">
            <span class="text-sm">Нет превью</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            class="absolute right-2 top-2 h-8 w-8 bg-background/95"
            title="Удалить скриншот"
            :aria-label="`Удалить скриншот ${index + 1}`"
            @click="removeScreenshot(index)"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <div class="space-y-2 p-3">
          <Label :for="`shot-title-${index}`">Подпись</Label>
          <Input
            :id="`shot-title-${index}`"
            v-model="shot.title"
            type="text"
            maxlength="255"
            placeholder="Название скриншота (необязательно)"
          />
          <p class="text-xs text-muted-foreground wrap-anywhere">
            {{ shot.file ? shot.file.name : 'Загруженный скриншот' }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
