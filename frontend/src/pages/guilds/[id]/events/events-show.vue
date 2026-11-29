<script setup lang="ts">
import { ref } from 'vue';
import type { EventHistoryItem } from '@/shared/api/eventHistoryApi';
import type { EventsFormTabId } from './events-form-types';
import EventsFormTabsHeader from './ui/EventsFormTabsHeader.vue';
import EventsShowInformationTab from './ui/EventsShowInformationTab.vue';
import EventsShowParticipantsTab from './ui/EventsShowParticipantsTab.vue';
import EventsShowScreenshotsTab from './ui/EventsShowScreenshotsTab.vue';

const props = defineProps<{ item: EventHistoryItem }>();
const activeTab = ref<EventsFormTabId>('information');
const exportParticipantsLoading = ref(false);
const exportParticipantsError = ref('');

async function exportParticipantsXlsx() {
  const current = props.item;
  const list = current?.participants;
  if (exportParticipantsLoading.value || !list?.length) return;
  exportParticipantsLoading.value = true;
  exportParticipantsError.value = '';
  try {
    const { exportEventParticipantsToXlsx } = await import(
      '@/shared/lib/eventHistoryParticipantsXlsx'
    );
    await exportEventParticipantsToXlsx({
      eventTitle: current.title,
      participants: list,
    });
  } catch (e: unknown) {
    exportParticipantsError.value =
      e instanceof Error ? e.message : 'Не удалось выгрузить участников.';
  } finally {
    exportParticipantsLoading.value = false;
  }
}
</script>

<template>
  <EventsFormTabsHeader
    v-model:active-tab="activeTab"
    :participants="item.participants?.length ?? 0"
    :screenshots="item.screenshots?.length ?? 0"
  >
    <template #information>
      <EventsShowInformationTab :item="item" />
    </template>
    <template #participants>
      <EventsShowParticipantsTab
        :item="item"
        :export-participants-loading="exportParticipantsLoading"
        :export-participants-error="exportParticipantsError"
        @export-participants-xlsx="exportParticipantsXlsx"
      />
    </template>
    <template #screenshots>
      <EventsShowScreenshotsTab :item="item" />
    </template>
  </EventsFormTabsHeader>
</template>
