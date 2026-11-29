<script setup lang="ts">
import { computed } from 'vue';
import type { GuildApplicationItem } from '@/shared/api/guildsApi';
import { Badge } from '@/shared/ui';
import { applicationKind } from './applicationKind';

const props = defineProps<{
  application: GuildApplicationItem;
  guildView?: boolean;
}>();
const statusColors: Record<GuildApplicationItem['status'], string> = {
  pending: 'bg-amber-100 text-amber-900 dark:bg-amber-400/10 dark:text-amber-300',
  invitation: 'bg-sky-100 text-sky-900 dark:bg-sky-400/10 dark:text-sky-300',
  approved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-300',
  rejected: 'bg-rose-50 text-rose-900 dark:bg-rose-400/10 dark:text-rose-300',
  revoked: 'bg-muted text-muted-foreground',
  withdrawn: 'bg-muted text-muted-foreground',
};
const label = computed(() => {
  const entry = props.application;
  switch (entry.status) {
    case 'pending': return 'На рассмотрении';
    case 'invitation': return props.guildView ? 'Ожидает ответа' : 'Ждёт вашего ответа';
    case 'approved': return applicationKind(entry).approved;
    case 'rejected': return applicationKind(entry).rejected;
    case 'revoked': return 'Отозвано гильдией';
    case 'withdrawn': return props.guildView ? 'Отозвана игроком' : 'Отозвана вами';
  }
});
</script>

<template>
  <Badge
    variant="outline"
    class="w-fit gap-1.5 rounded-full border-transparent px-2.5 py-1 font-medium"
    :class="statusColors[application.status]"
  >
    <span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    {{ label }}
  </Badge>
</template>
