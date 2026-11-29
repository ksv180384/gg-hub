<script setup lang="ts">
import { computed } from 'vue';
import type { GuildApplicationFormFieldDto } from '@/shared/api/guildsApi';
import { Input, Label, MultiSelect, Select } from '@/shared/ui';
import { selectedAnswers, validScreenshot } from './answers';

const props = defineProps<{
  field: GuildApplicationFormFieldDto;
  disabled: boolean;
}>();

const answer = defineModel<string>({ default: '' });
const id = computed(() => `application-field-${props.field.id}`);
const options = computed(() => (props.field.options ?? []).map(value => ({ value, label: value })));
const invalidImage = computed(() => props.field.type === 'screenshot' && !!answer.value.trim() && !validScreenshot(answer.value.trim()));
</script>

<template>
  <div class="grid min-w-0 gap-2">
    <Label :for="id" class="leading-snug wrap-anywhere">
      {{ field.name }}<span v-if="field.required" class="text-muted-foreground"> *</span>
    </Label>
    <Select
      v-if="field.type === 'select' && options.length"
      :id="id"
      v-model="answer"
      :options="options"
      placeholder="Выберите вариант"
      :disabled="disabled"
      :required="field.required"
      trigger-class="h-11 w-full rounded-lg"
      content-class="reading-theme"
    />
    <MultiSelect
      v-else-if="field.type === 'multiselect' && options.length"
      :trigger-id="id"
      :model-value="selectedAnswers(answer)"
      :options="options"
      :disabled="disabled"
      placeholder="Выберите варианты"
      search-placeholder="Поиск варианта"
      empty-text="Нет вариантов"
      trigger-class="h-11 w-full rounded-lg"
      content-class="reading-theme"
      @update:model-value="answer = JSON.stringify($event.map(String))"
    />
    <textarea
      v-else-if="field.type === 'textarea'"
      :id="id"
      v-model="answer"
      rows="3"
      :disabled="disabled"
      :required="field.required"
      class="w-full resize-y rounded-lg border bg-muted/25 px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 md:text-sm"
    />
    <Input
      v-else
      :id="id"
      v-model="answer"
      :type="field.type === 'screenshot' ? 'url' : 'text'"
      :placeholder="field.type === 'screenshot' ? 'https://…' : undefined"
      :disabled="disabled"
      :required="field.required"
      :aria-invalid="invalidImage || undefined"
      :aria-describedby="field.type === 'screenshot' ? id + '-hint' : undefined"
      class="h-11 rounded-lg"
    />
    <p
      v-if="field.type === 'screenshot'"
      :id="id + '-hint'"
      class="text-xs"
      :class="invalidImage ? 'text-destructive' : 'text-muted-foreground'"
    >
      {{ invalidImage ? 'Проверьте адрес и формат изображения.' : 'Прямая ссылка на JPG, PNG, GIF, WebP или BMP.' }}
    </p>
  </div>
</template>
