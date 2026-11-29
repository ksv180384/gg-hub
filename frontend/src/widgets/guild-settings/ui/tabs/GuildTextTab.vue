<script setup lang="ts">
import { computed } from 'vue';
import { Button, Card, Label } from '@/shared/ui';
import RichTextEditor from '@/shared/ui/rich-text-editor/RichTextEditor.vue';
import PostPreviewContent from '@/shared/ui/post/PostPreviewContent.vue';

const props = defineProps<{
  kind: 'about' | 'charter';
  canEdit: boolean;
  saving: boolean;
  modelValue: string;
  previewMode: boolean;
  publishedText: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'update:previewMode': [value: boolean];
  save: [];
}>();

const isAbout = computed(() => props.kind === 'about');
const displayedText = computed(() => props.canEdit ? props.modelValue : props.publishedText);
</script>

<template>
  <Card class="grid min-w-0 gap-5 rounded-2xl p-5 shadow-none sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">{{ isAbout ? 'Описание гильдии' : 'Устав гильдии' }}</h2>
      <div v-if="canEdit" class="inline-flex gap-1 rounded-lg border bg-muted/30 p-1">
        <Button
          variant="ghost"
          size="sm"
          :aria-pressed="!previewMode"
          :class="{ 'bg-card text-foreground': !previewMode }"
          @click="emit('update:previewMode', false)"
        >
          Редактирование
        </Button>
        <Button
          variant="ghost"
          size="sm"
          :aria-pressed="previewMode"
          :class="{ 'bg-card text-foreground': previewMode }"
          @click="emit('update:previewMode', true)"
        >
          Предпросмотр
        </Button>
      </div>
    </div>

    <div v-if="canEdit && !previewMode" class="grid min-w-0 gap-2">
      <Label :for="`${kind}-text`" class="sr-only">{{ isAbout ? 'Описание гильдии' : 'Текст устава' }}</Label>
      <RichTextEditor
        v-if="isAbout"
        id="about-text"
        :model-value="modelValue"
        placeholder="Расскажите о вашей гильдии…"
        :disabled="saving"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <textarea
        v-else
        id="charter-text"
        :value="modelValue"
        :disabled="saving"
        rows="10"
        class="w-full resize-y rounded-lg border bg-background p-3 text-sm leading-relaxed focus-visible:outline-ring"
        placeholder="Правила гильдии…"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      />
    </div>
    <div v-else class="min-w-0 border-t pt-5">
      <PostPreviewContent
        v-if="isAbout && displayedText?.trim()"
        :content="displayedText"
        is-html
        layout="stacked"
        class="max-w-[72ch]"
      />
      <p v-else-if="displayedText?.trim()" class="max-w-[72ch] leading-relaxed whitespace-pre-wrap wrap-anywhere">
        {{ displayedText }}
      </p>
      <p v-else class="text-sm text-muted-foreground">
        {{ isAbout ? 'Описание пока не добавлено.' : 'Устав пока не добавлен.' }}
      </p>
    </div>
    <div v-if="canEdit" class="flex justify-end border-t pt-4">
      <Button class="min-h-10 rounded-lg" :disabled="saving" @click="emit('save')">
        {{ saving ? 'Сохранение…' : 'Сохранить' }}
      </Button>
    </div>
  </Card>
</template>

