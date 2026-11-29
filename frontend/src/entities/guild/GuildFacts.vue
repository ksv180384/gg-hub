<script setup lang="ts">
import { computed } from 'vue';
import { Crown, Globe, Server, Users } from '@lucide/vue';
import type { Guild } from '@/shared/api/guildsApi';

const props = defineProps<{ guild: Guild }>();

const facts = computed(() => [
  { label: 'Сервер', value: props.guild.server?.name, icon: Server },
  { label: 'Локализация', value: props.guild.localization?.name, icon: Globe },
  { label: 'Лидер', value: props.guild.leader?.name, icon: Crown },
  { label: 'Участники', value: props.guild.members_count, icon: Users },
].filter(fact => fact.value != null && fact.value !== ''));
</script>

<template>
  <dl v-if="facts.length" class="grid grid-cols-2 gap-x-4 gap-y-3">
    <div v-for="fact in facts" :key="fact.label" class="min-w-0">
      <dt class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <component :is="fact.icon" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ fact.label }}
      </dt>
      <dd class="mt-1 text-sm font-medium wrap-anywhere">{{ fact.value }}</dd>
    </div>
  </dl>
</template>
