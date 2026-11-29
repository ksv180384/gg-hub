<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import {
  Button,
  Input,
  Label,
} from '@/shared/ui';
import { DialogTitle, DialogDescription } from 'radix-vue';

export type GuildEventFormFields = {
  character_id: number;
  title: string;
  description: string;
  starts_at: string;
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  recurrence_ends_at: string;
  send_discord_notification: boolean;
};

const props = defineProps<{
  modalEditingId: number | null;
  formError: string;
  formLoading: boolean;
  loadingMyCharacters: boolean;
  myCharactersInGuild: { id: number; name: string }[];
  canDeleteEvent: boolean;
  showDiscordNotificationToggle: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });
const form = defineModel<GuildEventFormFields>('form', { required: true });

const emit = defineEmits<{
  submit: [];
  cancel: [];
  deleteFromEdit: [];
}>();

function onOpenUpdate(v: boolean) {
  open.value = v;
  if (!v) emit('cancel');
}
</script>

<template>
  <ResponsiveModal
    :open="open"
    @update:open="onOpenUpdate"
    :aria-describedby="undefined"
  >
    <DialogTitle class="text-lg font-semibold">
      {{ props.modalEditingId != null ? 'Редактировать событие' : 'Новое событие' }}
    </DialogTitle>
    <DialogDescription class="text-sm text-muted-foreground">
      Заполните данные события. Поля со звёздочкой обязательны.
    </DialogDescription>

    <form class="flex flex-col gap-4" @submit.prevent="emit('submit')">
      <div v-if="props.modalEditingId == null" class="space-y-2">
        <Label for="event-character">Персонаж (от имени кого создаётся) *</Label>
        <select
          id="event-character"
          v-model.number="form.character_id"
          class="flex h-9 w-full rounded-lg border border-border/80 bg-background px-3 py-1 text-sm text-foreground shadow-sm transition-all duration-150 hover:border-primary/25 focus-visible:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-70"
          :disabled="props.loadingMyCharacters"
        >
          <option :value="0">
            {{ props.loadingMyCharacters ? 'Загрузка…' : props.myCharactersInGuild.length ? '— Выберите персонажа —' : 'Нет персонажей в гильдии' }}
          </option>
          <option
            v-for="c in props.myCharactersInGuild"
            :key="c.id"
            :value="c.id"
          >
            {{ c.name }}
          </option>
        </select>
      </div>
      <div class="space-y-2">
        <Label for="event-title">Название *</Label>
        <Input
          id="event-title"
          v-model="form.title"
          type="text"
          placeholder="Название события"
          maxlength="255"
          required
          class="w-full"
        />
      </div>
      <div class="space-y-2">
        <Label for="event-desc">Описание</Label>
        <textarea
          id="event-desc"
          v-model="form.description"
          rows="3"
          class="flex min-h-20 w-full rounded-lg border border-border/80 bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-all duration-150 placeholder:text-muted-foreground hover:border-primary/25 focus-visible:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-70"
          placeholder="Описание (необязательно)"
        />
      </div>
      <div class="space-y-2">
        <Label for="event-start">Начало *</Label>
        <Input
          id="event-start"
          v-model="form.starts_at"
          type="datetime-local"
          required
          class="w-full"
        />
      </div>
      <div class="space-y-2">
        <Label for="event-recurrence">Повторение</Label>
        <select
          id="event-recurrence"
          v-model="form.recurrence"
          class="flex h-9 w-full rounded-lg border border-border/80 bg-background px-3 py-1 text-sm text-foreground shadow-sm transition-all duration-150 hover:border-primary/25 focus-visible:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-70"
        >
          <option value="once">Один раз</option>
          <option value="daily">Ежедневно</option>
          <option value="weekly">Еженедельно</option>
          <option value="monthly">Ежемесячно</option>
          <option value="yearly">Ежегодно</option>
        </select>
      </div>
      <div v-if="form.recurrence !== 'once'" class="space-y-2">
        <Label for="event-recurrence-end">Повторять до</Label>
        <Input
          id="event-recurrence-end"
          v-model="form.recurrence_ends_at"
          type="datetime-local"
          class="w-full"
        />
      </div>
      <div v-if="props.showDiscordNotificationToggle" class="flex items-start gap-2 rounded-md border border-border/60 p-2">
        <input
          id="event-send-discord-notification"
          v-model="form.send_discord_notification"
          type="checkbox"
          class="mt-1 h-4 w-4 shrink-0 rounded border-input"
        >
        <Label for="event-send-discord-notification" class="font-normal leading-snug">
          Отправлять оповещение в Discord
        </Label>
      </div>

      <p v-if="props.formError" class="text-sm text-destructive">{{ props.formError }}</p>

      <div class="flex flex-wrap justify-between gap-2 pt-2">
        <div v-if="props.modalEditingId != null && props.canDeleteEvent">
          <Button
            type="button"
            variant="ghost"
            class="text-destructive hover:bg-destructive/10 hover:text-destructive"
            :disabled="props.formLoading"
            @click="emit('deleteFromEdit')"
          >
            Удалить
          </Button>
        </div>
        <div class="flex gap-2 ms-auto">
          <Button type="button" variant="outline" :disabled="props.formLoading" @click="emit('cancel')">
            Отмена
          </Button>
          <Button type="submit" :disabled="props.formLoading">
            {{ props.formLoading ? 'Сохранение…' : props.modalEditingId != null ? 'Сохранить' : 'Создать' }}
          </Button>
        </div>
      </div>
    </form>
  </ResponsiveModal>
</template>
