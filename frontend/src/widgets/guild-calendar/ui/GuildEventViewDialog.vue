<script setup lang="ts">
import { Pencil, Trash2 } from '@lucide/vue';
import { recurrenceLabels } from '@/entities/guild-calendar/lib/recurrence';
import type { GuildEvent } from '@/shared/api/eventsApi';
import { Button } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

defineProps<{ event: GuildEvent; canEdit: boolean; canDelete: boolean }>();
const emit = defineEmits<{ close: []; edit: []; delete: [] }>();
const dateTime = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
</script>

<template>
  <TitledModal open size="compact" :title="event.title" @close="emit('close')">
    <dl class="event-facts grid gap-4 rounded-xl border bg-muted/25 p-4 text-sm">
      <div>
        <dt>Начало события</dt>
        <dd><time :datetime="event.starts_at">{{ dateTime.format(new Date(event.starts_at)) }}</time></dd>
      </div>
      <div v-if="event.ends_at">
        <dt>Окончание события</dt>
        <dd><time :datetime="event.ends_at">{{ dateTime.format(new Date(event.ends_at)) }}</time></dd>
      </div>
      <div v-if="event.recurrence && event.recurrence !== 'once'">
        <dt>Повторение</dt>
        <dd>{{ recurrenceLabels[event.recurrence] }}</dd>
      </div>
      <div v-if="event.recurrence_ends_at">
        <dt>Повторять до</dt>
        <dd><time :datetime="event.recurrence_ends_at">{{ dateTime.format(new Date(event.recurrence_ends_at)) }}</time></dd>
      </div>
      <div v-if="event.creator?.name">
        <dt>Организатор</dt>
        <dd>{{ event.creator.name }}</dd>
      </div>
    </dl>
    <p v-if="event.description" class="mt-4 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{{ event.description }}</p>
    <p v-if="event.declined_characters?.length" class="mt-4 text-sm text-muted-foreground wrap-anywhere">
      Не смогут прийти — {{ event.declined_characters.map(character => character.name).join(', ') }}
    </p>
    <template v-if="canEdit || canDelete" #footer>
      <Button v-if="canDelete" variant="ghost" class="mr-auto text-destructive" @click="emit('delete')">
        <Trash2 aria-hidden="true" />
        Удалить
      </Button>
      <Button v-if="canEdit" variant="outline" @click="emit('edit')">
        <Pencil aria-hidden="true" />
        Редактировать
      </Button>
    </template>
  </TitledModal>
</template>

<style scoped>
.event-facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
}
.event-facts dt {
  margin-bottom: 0.25rem;
  font-size: 0.75rem;
  color: var(--muted-foreground);
}
.event-facts dd {
  overflow-wrap: anywhere;
}
</style>
