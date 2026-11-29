<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { nextTick, reactive } from 'vue';
import { Plus, RefreshCw } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import { useGuildCalendar } from '@/features/guild-calendar';
import NotFoundPage from '@/pages/not-found/index.vue';
import { Button, Calendar, Card } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildCalendarSelectedDayCard from './GuildCalendarSelectedDayCard.vue';
import GuildEventFormDialog from './GuildEventFormDialog.vue';
import GuildEventViewDialog from './GuildEventViewDialog.vue';

const model = reactive(useGuildCalendar());

async function focusAgenda() {
  await nextTick();
  document.getElementById('calendar-agenda-title')?.focus();
}
</script>

<template>
  <NotFoundPage v-if="model.notFound" />
  <JournalFeed v-else aria-labelledby="guild-calendar-title">
    <header class="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
      <div class="min-w-0">
        <h1 id="guild-calendar-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Календарь событий</h1>
        <GuildIdentityLink v-if="model.guild" :guild="model.guild" />
      </div>
      <Button v-if="model.canAddEvent" @click="model.openForm()">
        <Plus aria-hidden="true" />
        Добавить событие
      </Button>
    </header>
    <HistoryRetentionNote kind="calendar" />

    <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
      <Calendar
        :selected-date="model.selectedDate"
        :events="model.calendarEvents"
        :show-new-event-button="false"
        @view-range="model.onViewRange"
        @show-agenda="focusAgenda"
        @select-date="model.selectedDate = $event"
        @click-event="model.viewing = $event"
      />
    </Card>
    <Card v-if="model.error" class="grid justify-items-center gap-3 rounded-2xl px-4 py-8 shadow-none">
      <p role="alert">{{ model.error }}</p>
      <Button variant="outline" @click="model.loadPage">
        <RefreshCw aria-hidden="true" />
        Повторить
      </Button>
    </Card>
    <GuildCalendarSelectedDayCard
      v-else
      :date="model.selectedDate"
      :loading="model.loading"
      :events="model.eventsForSelectedDay"
      :can-edit="model.canEditEvent"
      :can-delete="model.canDeleteEvent"
      @open="model.viewing = $event"
      @edit="model.openForm"
      @delete="model.askDelete"
    />

    <GuildEventViewDialog
      v-if="model.viewEvent"
      :event="model.viewEvent"
      :can-edit="model.canEditEvent"
      :can-delete="model.canDeleteEvent"
      @close="model.viewing = null"
      @edit="model.openForm(model.viewEvent)"
      @delete="model.askDelete(model.viewEvent)"
    />
    <GuildEventFormDialog
      v-model:form="model.form"
      :open="model.formOpen"
      :editing="!!model.editing"
      :series="!!model.editing?.recurrence && model.editing.recurrence !== 'once'"
      :error="model.formError"
      :busy="model.saving"
      :characters="model.guild?.my_characters ?? []"
      :can-delete="model.canDeleteEvent"
      :show-discord="model.guild?.discord_notify_event_starting === true"
      @submit="model.submitForm"
      @close="model.formOpen = false"
      @delete="model.editing && model.askDelete(model.editing)"
    />
    <ConfirmDialog
      :open="!!model.deleting"
      title="Удалить событие?"
      confirm-label="Удалить"
      :loading="model.deleteBusy"
      class="reading-theme"
      @update:open="!$event && (model.deleting = null)"
      @confirm="model.confirmDelete"
    >
      <template #description>
        <span class="block wrap-anywhere">
          {{ model.deleting?.recurrence && model.deleting.recurrence !== 'once'
            ? 'Из календаря будут удалены все повторения события «' + model.deleting.title + '».'
            : 'Событие «' + (model.deleting?.title ?? '') + '» будет удалено из календаря.' }}
        </span>
        <span v-if="model.deleteError" role="alert" class="mt-2 block text-destructive">{{ model.deleteError }}</span>
      </template>
    </ConfirmDialog>
  </JournalFeed>
</template>
