<script setup lang="ts">
import { ref } from 'vue';
import { Input, Label } from '@/shared/ui';
import type { ServerDetails } from '@/shared/api/gamesApi';

defineProps<{ idPrefix: string }>();
const details = defineModel<ServerDetails>({ required: true });
const customSlug = ref(false);

function updateName(name: string) {
  const suggested = name.trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  details.value = { name, slug: customSlug.value ? details.value.slug : suggested };
}

function updateSlug(slug: string) {
  customSlug.value = Boolean(slug);
  details.value = { ...details.value, slug };
}
</script>

<template>
  <div class="grid gap-3 sm:grid-cols-2">
    <div class="space-y-1.5">
      <Label :for="`${idPrefix}-name`">Название сервера</Label>
      <Input
        :id="`${idPrefix}-name`"
        :model-value="details.name"
        placeholder="Aurora"
        maxlength="255"
        required
        @update:model-value="updateName"
      />
    </div>
    <div class="space-y-1.5">
      <Label :for="`${idPrefix}-slug`">URL-идентификатор</Label>
      <Input
        :id="`${idPrefix}-slug`"
        :model-value="details.slug"
        placeholder="aurora"
        maxlength="255"
        required
        @update:model-value="updateSlug"
      />
    </div>
  </div>
</template>
