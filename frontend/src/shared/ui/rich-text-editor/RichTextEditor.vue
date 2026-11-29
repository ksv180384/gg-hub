<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { watch, ref } from 'vue';
import {
  TextAlignStart, TextAlignCenter, TextAlignEnd, Bold, Italic, Underline as UnderlineIcon,
  Strikethrough, Link2, List, ListOrdered, Heading2, Image as ImageIcon, ImagePlus, Video,
} from '@lucide/vue';
import { NodeSelection } from '@tiptap/pm/state';
import EditorToolbarButton from './EditorToolbarButton.vue';
import { useEditor, EditorContent } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import { TextStyle, FontSize } from '@tiptap/extension-text-style';
import { DialogTitle, DialogDescription } from 'radix-vue';
import { Button, Tooltip, TooltipProvider, Input, Label } from '@/shared/ui';
import {
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/shared/ui';
import { cn } from '@/shared/lib/utils';
import { ImageWithSizeAlign } from './image-extended';
import { VideoEmbed, parseVideoUrl, type VideoAlignment } from './video-embed';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    disabled?: boolean;
    class?: string;
  }>(),
  { placeholder: '', disabled: false }
);

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>();

const alignments = [
  { value: 'left', label: 'Слева', icon: TextAlignStart },
  { value: 'center', label: 'По центру', icon: TextAlignCenter },
  { value: 'right', label: 'Справа', icon: TextAlignEnd },
] as const;
const videoAlignment = ref<VideoAlignment>('left');

const imageUrl = ref('');
const currentFontSize = ref('default');

const imageFileInputEl = ref<HTMLInputElement | null>(null);

const linkDialogOpen = ref(false);
const imageDialogOpen = ref(false);
const videoDialogOpen = ref(false);
const linkUrlInput = ref('');
const imageUrlInput = ref('');
const videoUrlInput = ref('');
const videoUrlError = ref('');

const fontSizeOptions = [
  { value: 'default', label: 'Обычный' },
  { value: '12px', label: '12px' },
  { value: '14px', label: '14px' },
  { value: '16px', label: '16px' },
  { value: '18px', label: '18px' },
  { value: '20px', label: '20px' },
  { value: '24px', label: '24px' },
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл изображения'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не удалось загрузить изображение'));
    img.src = src;
  });
}

async function imageFileToEmbeddedDataUrl(file: File): Promise<string> {
  const dataUrl = await fileToDataUrl(file);
  const img = await loadImage(dataUrl);

  const max = 1280;
  const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return dataUrl;
  }
  ctx.drawImage(img, 0, 0, w, h);

  // Сильно уменьшает размер по сравнению с исходным PNG/base64.
  return canvas.toDataURL('image/webp', 0.85);
}

async function insertImageFiles(files: File[]) {
  if (!editor.value || props.disabled) return;
  const images = files.filter((f) => f.type.startsWith('image/'));
  if (images.length === 0) return;

  for (const file of images) {
    try {
      const dataUrl = await imageFileToEmbeddedDataUrl(file);
      if (!dataUrl.startsWith('data:image/')) continue;
      editor.value.chain().focus().setImage({ src: dataUrl }).run();
    } catch {
      // игнорируем конкретный файл
    }
  }
}

function openImageFilePicker() {
  if (props.disabled) return;
  imageFileInputEl.value?.click();
}

async function onImageFilesSelected(e: Event) {
  const input = e.target as HTMLInputElement | null;
  const fileList = input?.files;
  if (!fileList) return;
  await insertImageFiles(Array.from(fileList));
  // чтобы повторно выбрать тот же файл
  if (input) input.value = '';
}

const editor = useEditor({
  content: props.modelValue || '',
  extensions: [
    // В StarterKit v3 уже есть link и underline — отключаем, ниже подключаем свои с настройками.
    StarterKit.configure({ link: false, underline: false }),
    Placeholder.configure({ placeholder: props.placeholder }),
    TextStyle,
    FontSize,
    TextAlign.configure({ types: ['paragraph', 'heading'] }),
    Underline,
    Link.configure({ openOnClick: false, HTMLAttributes: { target: '_blank', rel: 'noopener' } }),
    ImageWithSizeAlign,
    VideoEmbed.configure({ width: 640, height: 360 }),
  ],
  editable: !props.disabled,
  editorProps: {
    attributes: {
      class:
        'min-h-64 w-full px-4 py-4 text-base leading-relaxed sm:min-h-80 sm:px-5 outline-none prose prose-sm max-w-none dark:prose-invert [&_p]:my-2 first:[&_p]:mt-0 last:[&_p]:mb-0 [&_img]:max-w-full [&_img[data-wrap="left"]]:float-left [&_img[data-wrap="left"]]:mr-4 [&_img[data-wrap="left"]]:mb-2 [&_img[data-wrap="right"]]:float-right [&_img[data-wrap="right"]]:ml-4 [&_img[data-wrap="right"]]:mb-2 [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 [&_ol]:space-y-1 [&_li]:my-0.5 [&_.video-embed-wrapper]:my-4 [&_.video-embed-wrapper_iframe]:rounded-lg [&_.video-embed-wrapper_iframe]:max-w-full',
    },
    handleClickOn: (view, _pos, node, nodePos) => {
      if (props.disabled || node.type.name !== 'videoEmbed') return false;
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
      view.focus();
      return true;
    },
    handlePaste: (_view, event) => {
      if (props.disabled) return false;
      const e = event as ClipboardEvent;
      const dt = e.clipboardData;
      const files = dt ? Array.from(dt.files ?? []) : [];
      const hasImages = files.some((f) => f.type.startsWith('image/'));
      if (!hasImages) return false;
      e.preventDefault();
      void insertImageFiles(files);
      return true;
    },
    handleDrop: (_view, event) => {
      if (props.disabled) return false;
      const e = event as DragEvent;
      const dt = e.dataTransfer;
      const files = dt ? Array.from(dt.files ?? []) : [];
      const hasImages = files.some((f) => f.type.startsWith('image/'));
      if (!hasImages) return false;
      e.preventDefault();
      void insertImageFiles(files);
      return true;
    },
  },
  onUpdate: ({ editor }) => {
    emit('update:modelValue', editor.getHTML());
  },
  onSelectionUpdate: ({ editor }) => {
    const attrs = editor.getAttributes('textStyle');
    currentFontSize.value = attrs.fontSize && fontSizeOptions.some((o) => o.value === attrs.fontSize)
      ? attrs.fontSize
      : 'default';
  },
});

watch(
  () => props.modelValue,
  (val) => {
    const html = val || '';
    if (editor.value && editor.value.getHTML() !== html) {
      editor.value.commands.setContent(html, { emitUpdate: false });
    }
  }
);

watch(
  () => props.disabled,
  (disabled) => {
    editor.value?.setEditable(!disabled);
  }
);

function openLinkDialog() {
  if (!editor.value || props.disabled) return;
  linkUrlInput.value = editor.value.getAttributes('link').href || 'https://';
  linkDialogOpen.value = true;
}

function submitLink() {
  if (!editor.value) return;
  const url = linkUrlInput.value.trim();
  if (url === '') {
    editor.value.chain().focus().extendMarkRange('link').unsetLink().run();
  } else {
    editor.value.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }
  linkDialogOpen.value = false;
}

function removeLink() {
  if (!editor.value) return;
  editor.value.chain().focus().extendMarkRange('link').unsetLink().run();
  linkDialogOpen.value = false;
}

function openImageDialog() {
  if (!editor.value || props.disabled) return;
  imageUrlInput.value = imageUrl.value || 'https://';
  imageDialogOpen.value = true;
}

function openVideoDialog() {
  if (!editor.value || props.disabled) return;
  videoAlignment.value = 'left';
  videoUrlInput.value = '';
  videoUrlError.value = '';
  videoDialogOpen.value = true;
}

function extractSrcFromPastedIframe(pastedText: string): string | null {
  // Ищем src="..." или src='...' в iframe
  const m =
    pastedText.match(/<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i) ??
    pastedText.match(/src\s*=\s*["'](https?:\/\/[^"']+)["']/i);
  return m?.[1] ?? null;
}

async function onVideoUrlPaste(e: ClipboardEvent) {
  e.preventDefault();
  e.stopPropagation();

  let pasted =
    e.clipboardData?.getData('text/html') ||
    e.clipboardData?.getData('text/plain');

  if (!pasted && navigator.clipboard?.readText) {
    try {
      pasted = await navigator.clipboard.readText();
    } catch {
      // clipboard API недоступен
    }
  }

  if (pasted) {
    const src = extractSrcFromPastedIframe(pasted);
    if (src && (src.includes('youtube') || src.includes('vk.com'))) {
      videoUrlInput.value = src;
      videoUrlError.value = '';
    } else {
      // Не iframe — вставляем как есть (отменяем preventDefault уже поздно, вставляем вручную)
      videoUrlInput.value = pasted;
    }
  }
}

function submitVideo() {
  if (!editor.value) return;
  const url = videoUrlInput.value.trim();
  if (!url) return;
  const parsed = parseVideoUrl(url);
  if (!parsed) {
    videoUrlError.value = 'Неверная ссылка. Поддерживаются YouTube и VK.';
    return;
  }
  videoUrlError.value = '';
  editor.value.chain().focus().setVideoEmbed({ src: url, align: videoAlignment.value }).run();
  videoDialogOpen.value = false;
}

function submitImage() {
  if (!editor.value) return;
  const url = imageUrlInput.value.trim();
  if (!url) return;
  imageUrl.value = url;
  editor.value.chain().focus().setImage({ src: url }).run();
  imageDialogOpen.value = false;
}

function setImageWidth(width: string) {
  if (!editor.value || props.disabled) return;
  editor.value.chain().focus().updateAttributes('image', { width }).run();
}

function setImageAlign(align: 'left' | 'center' | 'right') {
  if (!editor.value || props.disabled) return;
  editor.value.chain().focus().updateAttributes('image', { align }).run();
}

function setImageWrap(wrap: 'none' | 'left' | 'right') {
  if (!editor.value || props.disabled) return;
  editor.value.chain().focus().updateAttributes('image', { wrap }).run();
}

function setFontSize(size: string) {
  if (!editor.value || props.disabled) return;
  currentFontSize.value = size;
  if (size === 'default') {
    editor.value.chain().focus().unsetFontSize().run();
  } else {
    editor.value.chain().focus().setFontSize(size).run();
  }
}

function setAlignment(align: VideoAlignment) {
  if (!editor.value || props.disabled) return;
  const chain = editor.value.chain().focus();
  if (editor.value.isActive('videoEmbed')) {
    chain.updateAttributes('videoEmbed', { align }).run();
  } else {
    chain.setTextAlign(align).run();
  }
}
</script>

<template>
  <div
    :class="
      cn(
        'rich-editor rounded-xl border bg-card text-sm transition-colors focus-within:border-ring/65',
        disabled && 'cursor-not-allowed opacity-60',
        props.class
      )
    "
  >
    <TooltipProvider>
      <div
        v-if="editor"
        class="editor-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-1 rounded-t-xl border-b bg-card p-2 md:top-14"
        role="group"
        aria-label="Форматирование"
      >
        <SelectRoot
          :model-value="currentFontSize"
          :disabled="disabled"
          @update:model-value="setFontSize"
        >
          <SelectTrigger
            class="h-7 w-[100px] border-0 bg-transparent px-2 shadow-none hover:bg-muted"
            aria-label="Размер шрифта"
            title="Размер шрифта"
          >
            <SelectValue placeholder="Шрифт" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="opt in fontSizeOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </SelectItem>
          </SelectContent>
        </SelectRoot>

        <div class="toolbar-group">
          <EditorToolbarButton
            label="Жирный"
            :icon="Bold"
            :active="editor.isActive('bold')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleBold().run()"
          />
          <EditorToolbarButton
            label="Курсив"
            :icon="Italic"
            :active="editor.isActive('italic')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleItalic().run()"
          />
          <EditorToolbarButton
            label="Подчёркивание"
            :icon="UnderlineIcon"
            :active="editor.isActive('underline')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleUnderline().run()"
          />
          <EditorToolbarButton
            label="Зачёркивание"
            :icon="Strikethrough"
            :active="editor.isActive('strike')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleStrike().run()"
          />
        </div>
        <div class="toolbar-group">
          <EditorToolbarButton
            v-for="item in alignments"
            :key="item.value"
            :label="(editor.isActive('videoEmbed') ? 'Видео' : 'Текст') + ' — ' + item.label"
            :icon="item.icon"
            :active="editor.isActive('videoEmbed') ? editor.getAttributes('videoEmbed').align === item.value : editor.isActive({ textAlign: item.value })"
            :disabled="disabled"
            @click="setAlignment(item.value)"
          />
        </div>
        <div class="toolbar-group">
          <EditorToolbarButton
            label="Маркированный список"
            :icon="List"
            :active="editor.isActive('bulletList')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleBulletList().run()"
          />
          <EditorToolbarButton
            label="Нумерованный список"
            :icon="ListOrdered"
            :active="editor.isActive('orderedList')"
            :disabled="disabled"
            @click="editor.chain().focus().toggleOrderedList().run()"
          />
          <EditorToolbarButton
            label="Заголовок 2"
            :icon="Heading2"
            :active="editor.isActive('heading', { level: 2 })"
            :disabled="disabled"
            @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
          />
        </div>
        <div class="toolbar-group">
          <EditorToolbarButton
            label="Вставить ссылку"
            :icon="Link2"
            :disabled="disabled"
            @click="openLinkDialog"
          />
          <EditorToolbarButton
            label="Изображение по ссылке"
            :icon="ImageIcon"
            :disabled="disabled"
            @click="openImageDialog"
          />
          <EditorToolbarButton
            label="Загрузить изображение"
            :icon="ImagePlus"
            :disabled="disabled"
            @click="openImageFilePicker"
          />
          <EditorToolbarButton
            label="Вставить видео"
            :icon="Video"
            :disabled="disabled"
            @click="openVideoDialog"
          />
        </div>

        <!-- Управление изображением (видно при выделении изображения) -->
        <template v-if="editor.isActive('image')">
          <Tooltip content="Размер: 25%" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              @click="setImageWidth('25%')"
            >
              25%
            </Button>
          </Tooltip>
          <Tooltip content="Размер: 50%" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              @click="setImageWidth('50%')"
            >
              50%
            </Button>
          </Tooltip>
          <Tooltip content="Размер: 75%" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              @click="setImageWidth('75%')"
            >
              75%
            </Button>
          </Tooltip>
          <Tooltip content="Размер: 100%" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              @click="setImageWidth('100%')"
            >
              100%
            </Button>
          </Tooltip>
          <Tooltip content="Изображение по левому краю" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 w-7 p-0"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').align === 'left' }"
              @click="setImageAlign('left')"
            >
              <span class="text-xs">◀</span>
            </Button>
          </Tooltip>
          <Tooltip content="Изображение по центру" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 w-7 p-0"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').align === 'center' }"
              @click="setImageAlign('center')"
            >
              <span class="text-xs">◆</span>
            </Button>
          </Tooltip>
          <Tooltip content="Изображение по правому краю" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 w-7 p-0"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').align === 'right' }"
              @click="setImageAlign('right')"
            >
              <span class="text-xs">▶</span>
            </Button>
          </Tooltip>
          <span class="mx-0.5 w-px self-stretch bg-border" aria-hidden="true" />
          <Tooltip content="Картинка справа, текст обтекает слева. Совет: поставьте картинку перед абзацем с текстом." side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').wrap === 'right' }"
              @click="setImageWrap('right')"
            >
              Справа
            </Button>
          </Tooltip>
          <Tooltip content="Картинка слева, текст обтекает справа. Совет: поставьте картинку перед абзацем с текстом." side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').wrap === 'left' }"
              @click="setImageWrap('left')"
            >
              Слева
            </Button>
          </Tooltip>
          <Tooltip content="Без обтекания текстом" side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 px-1 text-xs"
              :disabled="disabled"
              :class="{ 'bg-muted': editor.getAttributes('image').wrap === 'none' }"
              @click="setImageWrap('none')"
            >
              Нет
            </Button>
          </Tooltip>
        </template>
      </div>
    </TooltipProvider>
    <EditorContent :editor="editor" />

    <input
      ref="imageFileInputEl"
      class="hidden"
      type="file"
      accept="image/*"
      multiple
      @change="onImageFilesSelected"
    >

    <!-- Диалог добавления ссылки -->
    <ResponsiveModal
      v-model:open="linkDialogOpen"
      :aria-describedby="undefined"
    >
      <DialogTitle class="text-lg font-semibold">
        Вставить ссылку
      </DialogTitle>
      <DialogDescription class="text-sm text-muted-foreground">
        Введите URL страницы. Оставьте поле пустым, чтобы убрать ссылку с выделенного текста.
      </DialogDescription>
      <div class="grid gap-4 py-2">
        <div class="grid gap-2">
          <Label for="link-url">Адрес (URL)</Label>
          <Input
            id="link-url"
            v-model="linkUrlInput"
            type="url"
            placeholder="https://"
            class="w-full"
            @keydown.enter.prevent="submitLink"
          />
        </div>
      </div>
      <div class="flex flex-wrap justify-end gap-2 pt-2">
        <Button variant="outline" @click="linkDialogOpen = false">
          Отмена
        </Button>
        <Button
          v-if="editor?.getAttributes('link').href"
          variant="ghost"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          @click="removeLink"
        >
          Удалить ссылку
        </Button>
        <Button @click="submitLink">
          Применить
        </Button>
      </div>
    </ResponsiveModal>

    <!-- Диалог добавления изображения -->
    <ResponsiveModal
      v-model:open="imageDialogOpen"
      :aria-describedby="undefined"
    >
      <DialogTitle class="text-lg font-semibold">
        Вставить изображение
      </DialogTitle>
      <DialogDescription class="text-sm text-muted-foreground">
        Введите URL изображения. Поддерживаются ссылки на картинки в интернете.
      </DialogDescription>
      <div class="grid gap-4 py-2">
        <div class="grid gap-2">
          <Label for="image-url">Адрес изображения (URL)</Label>
          <Input
            id="image-url"
            v-model="imageUrlInput"
            type="url"
            placeholder="https://"
            class="w-full"
            @keydown.enter.prevent="submitImage"
          />
        </div>
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <Button variant="outline" @click="imageDialogOpen = false">
          Отмена
        </Button>
        <Button :disabled="!imageUrlInput.trim()" @click="submitImage">
          Вставить
        </Button>
      </div>
    </ResponsiveModal>

    <!-- Диалог добавления видео -->
    <ResponsiveModal
      v-model:open="videoDialogOpen"
      :aria-describedby="undefined"
    >
      <DialogTitle class="text-lg font-semibold">
        Вставить видео
      </DialogTitle>
      <DialogDescription class="text-sm text-muted-foreground">
        Вставьте ссылку на видео с YouTube или ВКонтакте.
      </DialogDescription>
      <div class="grid gap-4 py-2">
        <div class="grid gap-2">
          <Label for="video-url">Ссылка на видео</Label>
          <input
            id="video-url"
            v-model="videoUrlInput"
            type="text"
            placeholder="https://www.youtube.com/watch?v=... или https://vk.com/video..."
            class="flex h-9 w-full rounded-md border border-border bg-muted/25 px-3 py-1 text-base text-foreground shadow-none transition-colors duration-150 placeholder:text-muted-foreground hover:border-primary/25 hover:bg-background focus-visible:border-primary/45 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 md:text-sm"
            @keydown.enter.prevent="submitVideo"
            @paste="onVideoUrlPaste"
          >
          <p v-if="videoUrlError" class="text-sm text-destructive">
            {{ videoUrlError }}
          </p>
        </div>
        <fieldset class="grid gap-2">
          <legend class="mb-2 text-sm font-medium">Расположение видео</legend>
          <div class="flex flex-wrap gap-1">
            <label v-for="item in alignments" :key="item.value" class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-foreground has-checked:bg-muted">
              <input v-model="videoAlignment" type="radio" name="video-alignment" :value="item.value" class="accent-foreground" />
              {{ item.label }}
            </label>
          </div>
        </fieldset>
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <Button variant="outline" @click="videoDialogOpen = false">
          Отмена
        </Button>
        <Button :disabled="!videoUrlInput.trim()" @click="submitVideo">
          Вставить
        </Button>
      </div>
    </ResponsiveModal>
  </div>
</template>

<style scoped>
.toolbar-group {
  display: inline-flex;
  gap: 0.125rem;
  padding-inline-start: 0.25rem;
  border-inline-start: 1px solid var(--border);
}

.rich-editor :deep(.is-editor-empty:first-child::before) {
  float: left;
  height: 0;
  color: var(--muted-foreground);
  content: attr(data-placeholder);
  pointer-events: none;
}

.rich-editor :deep(.ProseMirror[contenteditable="true"] [data-video-embed]) {
  cursor: pointer;
}

.rich-editor :deep(.ProseMirror[contenteditable="true"] [data-video-embed] iframe) {
  pointer-events: none;
}

.rich-editor :deep(.ProseMirror-selectednode) {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
</style>
