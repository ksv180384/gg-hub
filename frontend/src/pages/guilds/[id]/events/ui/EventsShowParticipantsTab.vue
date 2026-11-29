<script setup lang="ts">
import { computed } from 'vue';
import { Download, UserRound } from '@lucide/vue';
import { Button } from '@/shared/ui';
import type {
  EventHistoryItem,
  EventHistoryParticipantDto,
} from '@/shared/api/eventHistoryApi';
import { calculateEventParticipantDkpPoints } from '@/shared/lib/calculateEventParticipantDkpPoints';

const props = defineProps<{
  item: EventHistoryItem;
  exportParticipantsLoading: boolean;
  exportParticipantsError: string;
}>();

const guildParticipantsForDkp = computed(() =>
  (props.item.participants ?? [])
    .filter((p) => p.character_id != null)
    .map((p) => ({
      character_id: p.character_id,
      dkp_coefficient: p.dkp?.coefficient ?? 1,
      dkp_points_override: p.dkp?.points_override ?? null,
    }))
);

function participantDkpPoints(p: EventHistoryParticipantDto): number | null {
  if (!props.item.dkp) {
    return null;
  }
  return calculateEventParticipantDkpPoints(
    props.item.dkp.base_points,
    {
      character_id: p.character_id,
      dkp_coefficient: p.dkp?.coefficient ?? 1,
      dkp_points_override: p.dkp?.points_override ?? null,
    },
    {
      distributeTotal: props.item.dkp.distribute_to_participants ?? false,
      guildParticipants: guildParticipantsForDkp.value,
    }
  );
}

const emit = defineEmits<{
  (e: 'exportParticipantsXlsx'): void;
}>();
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">Приняли участие</h2>
      <Button
        v-if="item.participants?.length"
        variant="outline"
        size="sm"
        :disabled="exportParticipantsLoading"
        @click="emit('exportParticipantsXlsx')"
      >
        <Download aria-hidden="true" />
        {{ exportParticipantsLoading ? 'Формируем…' : 'Скачать Excel' }}
      </Button>
    </div>
    <p v-if="exportParticipantsError" role="alert" class="text-sm text-destructive">
      {{ exportParticipantsError }}
    </p>
    <ul v-if="item.participants?.length" class="divide-y rounded-xl border px-3">
      <li v-for="p in item.participants" :key="p.id" class="flex min-w-0 items-center gap-3 py-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <UserRound class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium wrap-anywhere">{{ p.character?.name || p.external_name || `Персонаж #${p.character_id}` }}</p>
          <p v-if="p.character_id == null" class="text-xs text-muted-foreground">Сторонний участник</p>
        </div>
        <div v-if="item.dkp && participantDkpPoints(p) != null" class="text-right text-sm tabular-nums">
          <p class="font-semibold">{{ participantDkpPoints(p) }} ДКП</p>
          <p v-if="p.dkp?.points_override != null" class="text-xs text-muted-foreground">Коррекция</p>
          <p v-else-if="item.dkp.distribute_to_participants && p.dkp?.coefficient != null && p.dkp.coefficient !== 1" class="text-xs text-muted-foreground">
            Коэф. {{ p.dkp.coefficient }}
          </p>
        </div>
      </li>
    </ul>
    <p v-else class="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
      Участники не указаны.
    </p>
  </section>
</template>
