<script setup lang="ts">
import { BookOpen, FileText, ListChecks, Radio, Settings2 } from '@lucide/vue';
import { TabsList, TabsTrigger } from 'radix-vue';
import type { TabId } from '@/features/guild-settings';

defineProps<{ tabs: { id: TabId; label: string }[] }>();

const icons = {
  settings: Settings2,
  about: FileText,
  charter: BookOpen,
  application: ListChecks,
  discord: Radio,
};
</script>

<template>
  <TabsList
    aria-label="Разделы настроек гильдии"
    class="flex min-w-0 flex-wrap gap-1 rounded-xl border bg-muted/40 p-1.5"
  >
    <TabsTrigger
      v-for="tab in tabs"
      :key="tab.id"
      :value="tab.id"
      class="inline-flex min-h-10 grow items-center justify-center gap-2 rounded-lg border border-transparent px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:border-border data-[state=active]:bg-card data-[state=active]:text-foreground"
    >
      <component :is="icons[tab.id]" class="size-4 shrink-0" aria-hidden="true" />
      {{ tab.label }}
    </TabsTrigger>
  </TabsList>
</template>

