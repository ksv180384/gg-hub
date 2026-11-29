<script setup lang="ts">
import { computed } from 'vue';
import { Globe, Shield } from '@lucide/vue';
import type { CreatePostPayload } from '@/shared/api/postsApi';
import { Label, Select } from '@/shared/ui';

const props = defineProps<{
  scope: 'global' | 'guild';
  title: string;
  hint: string;
  guildName?: string;
  unavailable?: boolean;
  locked?: 'pending' | 'blocked';
}>();

const visible = defineModel<boolean>('visible', { required: true });
const status = defineModel<CreatePostPayload['status_global']>('status', { required: true });
const statusOptions = computed(() => [
  { value: 'draft', label: 'Черновик' },
  { value: 'published', label: 'Опубликован' },
  { value: 'hidden', label: 'Скрыт' },
  ...(status.value === 'rejected' ? [{ value: 'rejected', label: 'Отклонён' }] : []),
  ...(props.locked === 'pending' ? [{ value: 'pending', label: 'На модерации' }] : []),
  ...(props.locked === 'blocked' ? [{ value: 'blocked', label: 'Заблокирован' }] : []),
]);

const displayedStatus = computed({
  get: () => props.locked ?? (visible.value ? status.value : ''),
  set: (value: string) => {
    if (visible.value && !props.locked && (value === 'draft' || value === 'published' || value === 'hidden')) {
      status.value = value;
    }
  },
});
</script>

<template>
  <fieldset class="grid min-w-0 gap-3 border-t py-4 last:pb-0">
    <legend class="sr-only">{{ title }}</legend>
    <label class="flex items-center gap-2.5 text-sm font-semibold">
      <component :is="scope === 'global' ? Globe : Shield" class="size-4 text-muted-foreground" aria-hidden="true" />
      {{ title }}
      <input
        v-model="visible"
        type="checkbox"
        :aria-label="title"
        :disabled="!!locked || (unavailable && !visible)"
        class="ml-auto size-4 accent-foreground"
      />
    </label>
    <div class="grid gap-1.5">
      <Label :for="`status-${scope}`" class="text-xs text-muted-foreground">
        Статус<span class="sr-only"> — {{ title }}</span>
      </Label>
      <Select
        :id="`status-${scope}`"
        v-model="displayedStatus"
        :options="statusOptions"
        :disabled="!visible || !!locked"
        placeholder="Не включено"
        content-class="reading-theme min-w-(--radix-select-trigger-width)"
      />
    </div>
    <p class="min-h-[2lh] text-xs leading-4 text-muted-foreground">
      <template v-if="hint">{{ hint }}</template>
      <span v-else-if="guildName" class="block truncate" :title="guildName">{{ guildName }}</span>
    </p>
  </fieldset>
</template>
