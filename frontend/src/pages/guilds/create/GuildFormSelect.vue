<script setup lang="ts">
import { Label, Select, type SelectOption } from '@/shared/ui';

defineProps<{
  id: string;
  label: string;
  options: SelectOption[];
  placeholder: string;
  disabled?: boolean;
  error?: string;
}>();

const value = defineModel<string>({ required: true });
</script>

<template>
  <div class="grid min-w-0 content-start gap-2">
    <Label :for="id">{{ label }}</Label>
    <Select
      :id="id"
      v-model="value"
      :options="options"
      :placeholder="placeholder"
      :disabled="disabled"
      required
      trigger-class="h-11 w-full min-w-0 rounded-lg"
      content-class="reading-theme max-w-[calc(100vw-2rem)]"
    />
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </div>
</template>
