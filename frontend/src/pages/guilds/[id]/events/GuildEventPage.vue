<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Pencil, RefreshCw } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { eventHistoryApi, type EventHistoryItem } from '@/shared/api/eventHistoryApi';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import EventEditor from './events-form.vue';
import EventDetail from './events-show.vue';

const route = useRoute();
const router = useRouter();
const guildId = computed(() => Number(route.params.id));
const eventId = computed(() => Number(route.params.eventHistoryId));
const mode = computed(() => {
  if (route.name === 'guild-events-create') return 'create';
  return route.name === 'guild-events-edit' ? 'edit' : 'show';
});
const guild = ref<Guild | null>(null);
const item = ref<EventHistoryItem | null>(null);
type LoadState = 'loading' | 'ready' | 'missing' | 'error';
const settingsState = ref<LoadState>('loading');
const eventState = ref<LoadState>('loading');
const retry = ref(0);
const canEdit = computed(() => guild.value?.my_permission_slugs?.includes('redaktirovat-sobytie'));
const state = computed(() => {
  if (settingsState.value === 'missing' || eventState.value === 'missing') return 'missing';
  if (mode.value === 'show') return eventState.value;
  if (settingsState.value !== 'ready') return settingsState.value;
  if (eventState.value !== 'ready') return eventState.value;
  const permission = mode.value === 'create' ? 'dobavliat-sobytie' : 'redaktirovat-sobytie';
  return guild.value?.my_permission_slugs?.includes(permission) ? 'ready' : 'denied';
});
const pageTitle = computed(() => {
  if (mode.value === 'create') return 'Новое событие';
  if (mode.value === 'edit') return 'Редактирование события';
  return item.value?.title || 'Событие';
});

function failure(cause: unknown): LoadState {
  const status = (cause as ApiError)?.status;
  return status === 403 || status === 404 ? 'missing' : 'error';
}

const settingsRetry = ref(0);
watch([guildId, settingsRetry], async ([id], _, cleanup) => {
  let current = true;
  cleanup(() => { current = false; });
  guild.value = null;
  if (!Number.isSafeInteger(id) || id <= 0) {
    settingsState.value = 'missing';
    return;
  }
  settingsState.value = 'loading';
  try {
    const settings = await guildsApi.getGuildForSettings(id);
    if (current) {
      guild.value = settings;
      settingsState.value = 'ready';
    }
  } catch (cause) {
    if (current) settingsState.value = failure(cause);
  }
}, { immediate: typeof window !== 'undefined' });

watch([guildId, eventId, mode, retry], async ([id, recordId, kind], _, cleanup) => {
  let current = true;
  cleanup(() => { current = false; });
  item.value = null;
  if (kind === 'create') {
    eventState.value = 'ready';
    return;
  }
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(recordId) || recordId <= 0) {
    eventState.value = 'missing';
    return;
  }
  eventState.value = 'loading';
  try {
    const record = await eventHistoryApi.get(id, recordId);
    if (!current) return;
    if (record?.id !== recordId || record.guild_id !== id) {
      eventState.value = 'missing';
      return;
    }
    item.value = record;
    eventState.value = 'ready';
  } catch (cause) {
    if (current) eventState.value = failure(cause);
  }
}, { immediate: typeof window !== 'undefined' });

function retryLoading() {
  if (settingsState.value === 'error') settingsRetry.value++;
  if (eventState.value === 'error') retry.value++;
}

const list = computed(() => ({ name: 'guild-events', params: { id: guildId.value } }));
const fromDetail = computed(() => mode.value === 'edit' && previousPath() === router.resolve({
  name: 'guild-events-show', params: { id: guildId.value, eventHistoryId: eventId.value },
}).path);
function previousPath() {
  return String(router.options.history.state.back ?? '').split(/[?#]/, 1)[0];
}
function goBack() {
  if (fromDetail.value || previousPath() === router.resolve(list.value).path) {
    router.back();
    return;
  }
  void router.push(list.value);
}
</script>

<template>
  <NotFoundPage v-if="state === 'missing'" />
  <JournalFeed v-else aria-labelledby="event-page-title">
    <header class="grid min-w-0 gap-3">
      <Button
        variant="ghost"
        class="w-fit gap-2 px-0 font-medium hover:bg-transparent hover:underline"
        :aria-label="fromDetail ? 'К событию' : 'К списку событий'"
        @click="goBack"
      >
        <ArrowLeft aria-hidden="true" />
        {{ fromDetail ? 'К событию' : 'События гильдии' }}
      </Button>
      <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 id="event-page-title" class="text-2xl font-semibold tracking-tight wrap-anywhere md:text-3xl">
            {{ pageTitle }}
          </h1>
          <GuildIdentityLink v-if="guild" :guild="guild" />
        </div>
        <Button v-if="state === 'ready' && mode === 'show' && canEdit" variant="outline" as-child>
          <RouterLink :to="{ name: 'guild-events-edit', params: { id: guildId, eventHistoryId: eventId } }">
            <Pencil aria-hidden="true" />
            Редактировать
          </RouterLink>
        </Button>
      </div>
    </header>
    <HistoryRetentionNote v-if="state === 'ready'" kind="events" />
    <Card v-if="state === 'loading'" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none">
      <span class="sr-only">Загрузка события…</span>
      <Skeleton class="h-10 w-2/3" />
      <Skeleton class="h-20 w-full" />
    </Card>
    <Card v-else-if="state !== 'ready'" class="grid justify-items-center gap-3 rounded-2xl px-4 py-10 text-center shadow-none">
      <p role="alert">
        {{ state === 'error' ? 'Не удалось загрузить данные события.' : 'Недостаточно прав для изменения истории событий.' }}
      </p>
      <Button v-if="state === 'error'" variant="outline" @click="retryLoading">
        <RefreshCw aria-hidden="true" />
        Повторить
      </Button>
    </Card>
    <template v-else-if="mode === 'show' && item">
      <div v-if="settingsState === 'error'" class="flex flex-wrap items-center gap-3 text-sm">
        <p role="alert">Не удалось загрузить права и настройки гильдии.</p>
        <Button variant="outline" size="sm" @click="retryLoading">Повторить</Button>
      </div>
      <EventDetail :item="item" />
    </template>
    <EventEditor v-else-if="guild" :guild="guild" :event="item" @done="goBack" />
  </JournalFeed>
</template>
