<script setup lang="ts">
import type { ServerMerge } from '@/shared/api/gamesApi';
import { Button } from '@/shared/ui';

defineProps<{
  merge: ServerMerge;
  targetName?: string;
  busy: boolean;
}>();
const emit = defineEmits<{ resume: [] }>();
const labels = {
  pending: 'Объединение в очереди',
  running: 'Идёт объединение',
  completed: 'Объединение завершено',
  failed: 'Объединение приостановлено',
};
const stages: Record<string, string> = {
  characters: 'Персонажи',
  guilds: 'Гильдии',
  constant_parties: 'Конст-пати',
  server_groups: 'Группы серверов',
  finalizing: 'Завершение',
};
</script>

<template>
  <div class="space-y-2 rounded-xl border bg-muted/30 p-4 text-sm" aria-label="Статус объединения">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <strong role="status">{{ labels[merge.status] }}</strong>
      <span v-if="targetName" class="break-all text-muted-foreground">{{ targetName }}</span>
    </div>
    <progress
      class="block h-2 w-full overflow-hidden rounded-full accent-primary"
      :value="merge.progress_percent"
      max="100"
      aria-label="Прогресс объединения"
    />
    <div class="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
      <span>
        {{ stages[merge.current_stage ?? ''] ?? 'Обработано записей' }} ·
        {{ merge.processed_records }} / {{ merge.total_records }}
      </span>
      <span class="tabular-nums">{{ merge.progress_percent }}%</span>
    </div>
    <p v-if="merge.error_message" role="alert" class="break-words text-destructive">
      {{ merge.error_message }}
    </p>
    <Button v-if="merge.can_resume" size="sm" :disabled="busy" @click="emit('resume')">
      Продолжить объединение
    </Button>
  </div>
</template>
