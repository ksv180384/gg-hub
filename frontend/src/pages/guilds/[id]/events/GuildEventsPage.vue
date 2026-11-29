<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { CalendarDays, ListTree, Plus, RefreshCw, Search, SearchX } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import { useEventHistoryTitlesAdmin } from '@/features/guild-event-history-titles';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { eventHistoryApi, type EventHistoryItem } from '@/shared/api/eventHistoryApi';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { Button, Card, DateGroupedList, Input, Label, Select, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';
import { EventHistoryTitlesDialog } from '@/widgets/guild-event-history-titles';
import EventHistoryRow from './ui/EventHistoryRow.vue';

const props = defineProps<{ guildId: number }>();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const guild = ref<Guild | null>(null);
const entries = ref<EventHistoryItem[]>([]);
const loading = ref(true);
const notFound = ref(false);
const error = ref('');
const settingsError = ref(false);
const permissions = computed(() => guild.value?.my_permission_slugs ?? []);
const canCreate = computed(() => permissions.value.includes('dobavliat-sobytie'));
const canEdit = computed(() => permissions.value.includes('redaktirovat-sobytie'));
const canDelete = computed(() => permissions.value.includes('udaliat-sobytie'));
const titlesAdmin = reactive(useEventHistoryTitlesAdmin({ dkpEnabled: () => guild.value?.dkp_enabled === true }));

const sortOptions = [
  { value: 'desc', label: 'Сначала новые' },
  { value: 'asc', label: 'Сначала старые' },
];
const query = computed(() => typeof route.query.q === 'string' ? route.query.q : '');
const order = computed(() => route.query.order === 'asc' ? 'asc' : 'desc');
function updateQuery(changes: { q?: string; order?: string }) {
  void router.replace({
    name: 'guild-events',
    params: { id: props.guildId },
    query: {
      ...route.query,
      q: (changes.q ?? query.value) || undefined,
      order: (changes.order ?? order.value) === 'asc' ? 'asc' : undefined,
    },
  });
}

const timeZone = computed(() => auth.user?.timezone || undefined);
const monthFormat = computed(() => new Intl.DateTimeFormat('ru-RU', {
  month: 'long', year: 'numeric', timeZone: timeZone.value,
}));
const dateFormat = computed(() => new Intl.DateTimeFormat('ru-RU', {
  weekday: 'short', day: 'numeric', month: 'long', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone: timeZone.value,
}));
const groups = computed(() => {
  const search = query.value.trim().toLowerCase();
  const sorted = entries.value
    .filter(entry => !search || entry.title.toLowerCase().includes(search) || entry.description?.toLowerCase().includes(search))
    .map(entry => ({ entry, stamp: Date.parse(entry.occurred_at ?? '') }))
    .sort((a, b) => {
      const difference = (b.stamp || 0) - (a.stamp || 0) || b.entry.id - a.entry.id;
      return order.value === 'asc' ? -difference : difference;
    });
  const months = new Map<string, EventHistoryItem[]>();
  for (const { entry, stamp } of sorted) {
    const label = Number.isFinite(stamp) ? monthFormat.value.format(stamp) : 'Без даты';
    const group = months.get(label);
    if (group) group.push(entry);
    else months.set(label, [entry]);
  }
  return months;
});

function denied(cause: unknown) {
  const status = (cause as ApiError)?.status;
  return status === 403 || status === 404;
}

async function loadGuild() {
  settingsError.value = false;
  try {
    guild.value = await guildsApi.getGuildForSettings(props.guildId);
  } catch (cause) {
    if (denied(cause)) notFound.value = true;
    else settingsError.value = true;
  }
}

async function loadHistory() {
  loading.value = true;
  error.value = '';
  try {
    entries.value = await eventHistoryApi.list(props.guildId);
  } catch (cause) {
    if (denied(cause)) notFound.value = true;
    else error.value = 'Не удалось загрузить историю событий.';
  } finally {
    loading.value = false;
  }
}

const target = ref<EventHistoryItem | null>(null);
const deleting = ref(false);
const deleteError = ref('');
function askDelete(entry: EventHistoryItem) {
  if (!canDelete.value) return;
  deleteError.value = '';
  target.value = entry;
}

async function confirmDelete() {
  if (!target.value || deleting.value || !canDelete.value) return;
  const id = target.value.id;
  deleting.value = true;
  deleteError.value = '';
  try {
    await eventHistoryApi.delete(props.guildId, id);
    entries.value = entries.value.filter(entry => entry.id !== id);
    target.value = null;
  } catch (cause) {
    deleteError.value = cause instanceof Error ? cause.message : 'Не удалось удалить событие.';
  } finally {
    deleting.value = false;
  }
}

onMounted(() => {
  if (!Number.isSafeInteger(props.guildId) || props.guildId <= 0) {
    notFound.value = true;
    return;
  }
  void loadGuild();
  void loadHistory();
});
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <JournalFeed v-else aria-labelledby="guild-events-title">
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h1 id="guild-events-title" class="text-2xl font-semibold tracking-tight md:text-3xl">События гильдии</h1>
        <GuildIdentityLink v-if="guild" :guild="guild" />
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          variant="outline"
          class="max-sm:min-h-10 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs"
          :disabled="!guild"
          @click="titlesAdmin.openModal()"
        >
          <ListTree aria-hidden="true" />
          Виды событий
        </Button>
        <Button v-if="canCreate" as-child class="max-sm:min-h-10 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs">
          <RouterLink :to="{ name: 'guild-events-create', params: { id: guildId } }">
            <Plus aria-hidden="true" />
            Добавить событие
          </RouterLink>
        </Button>
      </div>
    </header>
    <HistoryRetentionNote kind="events" />
    <div v-if="settingsError" class="flex flex-wrap items-center gap-3 text-sm">
      <p role="alert">Не удалось загрузить права и настройки гильдии.</p>
      <Button variant="outline" size="sm" @click="loadGuild">Повторить</Button>
    </div>

    <Card class="min-w-0 overflow-clip rounded-2xl shadow-none">
      <div class="grid gap-3 border-b p-4 sm:grid-cols-[minmax(0,1fr)_13rem] sm:px-5">
        <div class="grid min-w-0 gap-1.5">
          <Label for="events-search">Поиск по событиям</Label>
          <div class="relative">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="events-search"
              :model-value="query"
              type="search"
              placeholder="Название или описание"
              class="h-10 bg-background pl-9"
              @update:model-value="updateQuery({ q: $event })"
            />
          </div>
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="events-order">Сортировка</Label>
          <Select
            id="events-order"
            :model-value="order"
            :options="sortOptions"
            trigger-class="h-10 w-full bg-background"
            content-class="reading-theme"
            @update:model-value="updateQuery({ order: $event })"
          />
        </div>
      </div>

      <div v-if="loading" role="status" class="divide-y">
        <span class="sr-only">Загрузка истории событий…</span>
        <div v-for="i in 3" :key="i" aria-hidden="true" class="flex items-center gap-4 p-4 sm:px-5">
          <Skeleton class="size-12 shrink-0 rounded-xl" />
          <div class="grid flex-1 gap-2">
            <Skeleton class="h-4 w-2/5" />
            <Skeleton class="h-3 w-1/4" />
          </div>
        </div>
      </div>
      <div v-else-if="error" class="grid justify-items-center gap-3 px-4 py-10 text-center">
        <p role="alert">{{ error }}</p>
        <Button variant="outline" @click="loadHistory">
          <RefreshCw aria-hidden="true" />
          Повторить
        </Button>
      </div>
      <div v-else-if="!groups.size" class="grid justify-items-center gap-3 px-4 py-12 text-center">
        <component :is="query.trim() ? SearchX : CalendarDays" class="size-6 text-muted-foreground" aria-hidden="true" />
        <p role="status" class="font-medium">
          {{ query.trim() ? 'По этому запросу событий не найдено.' : 'Пока нет записей в истории событий.' }}
        </p>
        <Button v-if="query.trim()" variant="outline" @click="updateQuery({ q: '' })">Очистить поиск</Button>
      </div>
      <DateGroupedList
        v-else
        v-slot="{ rows }"
        :groups="groups"
        unit="month"
        heading-tag="h2"
      >
        <ul class="divide-y">
          <EventHistoryRow
            v-for="event in rows"
            :key="event.id"
            :event="event"
            :date-format="dateFormat"
            :can-edit="canEdit"
            :can-delete="canDelete"
            @delete="askDelete"
          />
        </ul>
      </DateGroupedList>
    </Card>

    <ConfirmDialog
      :open="!!target"
      title="Удалить событие?"
      confirm-label="Удалить"
      class="reading-theme"
      :loading="deleting"
      @update:open="!$event && (target = null)"
      @confirm="confirmDelete"
    >
      <template #description>
        <span class="block wrap-anywhere">Событие «{{ target?.title }}» будет удалено из истории гильдии.</span>
        <span v-if="deleteError" role="alert" class="mt-2 block text-destructive">{{ deleteError }}</span>
      </template>
    </ConfirmDialog>

    <EventHistoryTitlesDialog
      v-model:open="titlesAdmin.open"
      v-model:form="titlesAdmin.form"
      v-model:edit-form="titlesAdmin.editForm"
      :loading="titlesAdmin.loading"
      :list-error="titlesAdmin.listError"
      :form-error="titlesAdmin.formError"
      :saving="titlesAdmin.saving"
      :deleting-id="titlesAdmin.deletingId"
      :sorted-titles="titlesAdmin.sortedTitles"
      :editing-id="titlesAdmin.editingId"
      :create-form-open="titlesAdmin.createFormOpen"
      :dkp-enabled="guild?.dkp_enabled === true"
      @retry="titlesAdmin.loadTitles"
      @open-create="titlesAdmin.openCreateForm()"
      @cancel-create="titlesAdmin.cancelCreateForm()"
      @create="titlesAdmin.createTitle()"
      @start-edit="titlesAdmin.startEdit"
      @save-edit="titlesAdmin.saveEdit()"
      @cancel-edit="titlesAdmin.resetEditForm()"
      @delete="titlesAdmin.deleteTitle"
    />
  </JournalFeed>
</template>
