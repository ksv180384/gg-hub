<script setup lang="ts">
import { computed } from 'vue';
import { Bell, Trash2 } from '@lucide/vue';
import { recurrenceLabels } from '@/entities/guild-calendar/lib/recurrence';
import type { EventRecurrence } from '@/shared/api/eventsApi';
import { Button, Input, Label, Select, Spinner } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';

type Fields = {
  character_id: number;
  title: string;
  description: string;
  starts_at: string;
  recurrence: EventRecurrence;
  recurrence_ends_at: string;
  send_discord_notification: boolean;
};
const props = defineProps<{
  open: boolean;
  editing: boolean;
  series: boolean;
  busy: boolean;
  error: string;
  characters: { id: number; name: string }[];
  canDelete: boolean;
  showDiscord: boolean;
}>();
const form = defineModel<Fields>('form', { required: true });
const emit = defineEmits<{ close: []; submit: []; delete: [] }>();
const characters = computed(() => props.characters.map(character => ({
  value: String(character.id),
  label: character.name,
})));
const repetitions = Object.entries(recurrenceLabels).map(([value, label]) => ({ value, label }));
</script>

<template>
  <TitledModal
    :open="open"
    :title="editing ? 'Редактировать событие' : 'Новое событие'"
    :subtitle="series ? 'Изменения применятся ко всем повторениям события.' : undefined"
    :busy="busy"
    @close="emit('close')"
  >
    <form id="guild-calendar-event-form" class="grid min-w-0 gap-5" @submit.prevent="emit('submit')">
      <HistoryRetentionNote kind="calendar" />
      <div class="grid gap-1.5">
        <Label for="event-title">Название</Label>
        <Input id="event-title" v-model="form.title" placeholder="Название события" maxlength="255" required />
      </div>
      <div v-if="!editing" class="grid gap-1.5">
        <Label for="event-character">От имени персонажа</Label>
        <Select
          id="event-character"
          :model-value="form.character_id ? String(form.character_id) : ''"
          :options="characters"
          :disabled="!characters.length"
          :placeholder="characters.length ? 'Выберите персонажа' : 'Нет персонажей в гильдии'"
          content-class="reading-theme"
          required
          @update:model-value="form.character_id = Number($event)"
        />
      </div>
      <div class="grid min-w-0 gap-4 rounded-xl border bg-muted/25 p-3 sm:grid-cols-2 sm:p-4">
        <div class="grid min-w-0 gap-1.5">
          <Label for="event-start">Начало</Label>
          <Input id="event-start" v-model="form.starts_at" type="datetime-local" class="min-w-0 scheme-light dark:scheme-dark" required />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="event-recurrence">Повторение</Label>
          <Select
            id="event-recurrence"
            v-model="form.recurrence"
            :options="repetitions"
            content-class="reading-theme"
          />
        </div>
        <div v-if="form.recurrence !== 'once'" class="grid min-w-0 gap-1.5 sm:col-span-2">
          <Label for="event-until">Повторять до</Label>
          <Input id="event-until" v-model="form.recurrence_ends_at" type="datetime-local" class="scheme-light dark:scheme-dark" :min="form.starts_at" />
        </div>
      </div>
      <div class="grid gap-1.5">
        <Label for="event-description">Описание</Label>
        <textarea
          id="event-description"
          v-model="form.description"
          rows="3"
          maxlength="5000"
          class="min-h-20 w-full rounded-lg border bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        />
      </div>
      <label v-if="showDiscord" class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium">
        <Bell class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="flex-1">Отправлять оповещение в Discord</span>
        <input v-model="form.send_discord_notification" type="checkbox" class="size-4 accent-foreground" />
      </label>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </form>
    <template #footer>
      <Button
        v-if="editing && canDelete"
        variant="ghost"
        size="icon"
        aria-label="Удалить событие"
        title="Удалить событие"
        class="mr-auto text-destructive"
        :disabled="busy"
        @click="emit('delete')"
      >
        <Trash2 aria-hidden="true" />
      </Button>
      <Button variant="outline" :disabled="busy" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="guild-calendar-event-form" :disabled="busy || (!editing && !form.character_id)">
        <Spinner v-if="busy" aria-hidden="true" />
        {{ editing ? 'Сохранить' : 'Создать' }}
      </Button>
    </template>
  </TitledModal>
</template>
