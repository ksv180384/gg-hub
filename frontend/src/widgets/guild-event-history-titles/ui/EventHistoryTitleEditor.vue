<script setup lang="ts">
import { CircleHelp } from '@lucide/vue';
import type { EventHistoryTitleForm } from '@/features/guild-event-history-titles';
import { Button, Input, Label, Spinner, Tooltip } from '@/shared/ui';

defineProps<{
  editing?: boolean;
  dkpEnabled: boolean;
  busy: boolean;
  error: string;
}>();
const model = defineModel<EventHistoryTitleForm>({ required: true });
const emit = defineEmits<{ save: []; cancel: [] }>();
</script>

<template>
  <form class="grid gap-4 rounded-xl border bg-muted/25 p-4" @submit.prevent="emit('save')">
    <div class="grid gap-3" :class="{ 'sm:grid-cols-2': dkpEnabled }">
      <div class="grid gap-1.5">
        <Label for="event-type-name">Название вида</Label>
        <Input id="event-type-name" v-model="model.name" maxlength="255" required :disabled="busy" class="bg-background" />
      </div>
      <div v-if="dkpEnabled" class="grid gap-1.5">
        <Label for="event-type-points">Очки ДКП</Label>
        <Input
          id="event-type-points"
          v-model="model.dkp_base_points"
          type="number"
          min="0"
          step="1"
          placeholder="Не задано"
          class="bg-background"
          :disabled="busy || model.distribute_dkp_to_participants"
        />
      </div>
    </div>
    <div v-if="dkpEnabled" class="flex items-center gap-2">
      <input
        id="event-type-distribute"
        v-model="model.distribute_dkp_to_participants"
        type="checkbox"
        class="size-4 shrink-0 accent-foreground"
        :disabled="busy"
        @change="model.distribute_dkp_to_participants && (model.dkp_base_points = '')"
      />
      <Label for="event-type-distribute" class="font-normal">Распределять очки по участникам события</Label>
      <Tooltip content="Очки задаются в событии и распределяются с учётом коэффициентов участников." side="top">
        <button type="button" aria-label="Как распределяются очки ДКП?" class="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground">
          <CircleHelp class="size-4" aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <div class="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" :disabled="busy" @click="emit('cancel')">Отмена</Button>
      <Button type="submit" :disabled="busy">
        <Spinner v-if="busy" aria-hidden="true" />
        {{ editing ? 'Сохранить' : 'Добавить' }}
      </Button>
    </div>
  </form>
</template>
