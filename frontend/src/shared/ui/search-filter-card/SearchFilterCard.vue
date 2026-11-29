<script setup lang="ts">
import { ref } from 'vue';
import { Search, SlidersHorizontal } from '@lucide/vue';
import Badge from '../badge/Badge.vue';
import Button from '../button/Button.vue';
import Card from '../card/Card.vue';
import Input from '../input/Input.vue';
import Label from '../label/Label.vue';

defineProps<{
  searchId: string;
  panelId: string;
  label: string;
  regionLabel?: string;
  placeholder?: string;
  activeCount: number;
}>();

const search = defineModel<string>({ required: true });
const open = ref(false);
</script>

<template>
  <Card class="grid min-w-0 gap-4 rounded-2xl p-3 shadow-none sm:p-4">
    <div role="search" :aria-label="regionLabel || label" class="flex min-w-0 items-center gap-2">
      <div class="relative min-w-0 flex-1">
        <Label :for="searchId" class="sr-only">{{ label }}</Label>
        <Search
          class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          :id="searchId"
          v-model="search"
          type="search"
          :placeholder="placeholder || label"
          class="h-11 rounded-lg pl-10"
        />
      </div>
      <Button
        variant="outline"
        class="h-11 shrink-0 rounded-lg px-3"
        :aria-expanded="open"
        :aria-controls="panelId"
        @click="open = !open"
      >
        <SlidersHorizontal aria-hidden="true" />
        Фильтры
        <Badge v-if="activeCount" variant="secondary" class="rounded-full px-1.5 tabular-nums">
          {{ activeCount }}
        </Badge>
      </Button>
    </div>
    <div v-show="open" :id="panelId" class="filter-fields border-t pt-4">
      <slot />
    </div>
  </Card>
</template>

<style scoped>
.filter-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 1rem;
}
</style>
