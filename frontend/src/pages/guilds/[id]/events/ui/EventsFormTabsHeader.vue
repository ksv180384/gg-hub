<script setup lang="ts">
import { FileText, Images, Users } from '@lucide/vue';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'radix-vue';
import { Card } from '@/shared/ui';
import { EVENTS_FORM_TABS, type EventsFormTabId } from '../events-form-types';

defineProps<{ participants: number; screenshots: number }>();
const active = defineModel<EventsFormTabId>('activeTab', { required: true });
const icons = { information: FileText, participants: Users, screenshots: Images };
</script>

<template>
  <Card class="min-w-0 rounded-2xl shadow-none">
    <TabsRoot v-model="active">
      <TabsList aria-label="Разделы события" class="flex min-w-0 flex-wrap gap-1 rounded-t-2xl border-b bg-muted/20 p-2 sm:gap-2 sm:px-4">
        <TabsTrigger
          v-for="tab in EVENTS_FORM_TABS"
          :key="tab.id"
          :value="tab.id"
          :aria-label="tab.label"
          class="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-transparent px-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:border-border data-[state=active]:bg-card data-[state=active]:text-foreground sm:flex-none sm:gap-2 sm:px-3 sm:text-sm"
        >
          <component :is="icons[tab.id]" class="hidden size-4 sm:block" aria-hidden="true" />
          {{ tab.label }}
          <span v-if="tab.id !== 'information'" class="text-[10px] tabular-nums text-muted-foreground sm:text-xs">
            {{ tab.id === 'participants' ? participants : screenshots }}
          </span>
        </TabsTrigger>
      </TabsList>
      <TabsContent
        v-for="tab in EVENTS_FORM_TABS"
        v-show="active === tab.id"
        :key="tab.id"
        :value="tab.id"
        force-mount
        class="min-w-0 p-4 focus-visible:outline-ring sm:p-6"
      >
        <slot :name="tab.id" />
      </TabsContent>
    </TabsRoot>
    <slot name="footer" />
  </Card>
</template>
