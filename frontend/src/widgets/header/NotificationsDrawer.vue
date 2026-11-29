<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { ref, computed, watch } from 'vue';
import { Bell, ListChecks, Trash2 } from '@lucide/vue';
import { Button, Spinner } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import type { NotificationItem } from '@/shared/api/notificationsApi';
import HeaderDrawer from './HeaderDrawer.vue';
import NotificationCard from './NotificationCard.vue';

interface Props {
  open: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string;
  actionError: string;
  loadingMore: boolean;
  hasMore: boolean;
  expandedId: number | null;
  deletingId: number | null;
  bulkDeleting: boolean;
  timezone?: string | null;
}

const props = withDefaults(defineProps<Props>(), {
  timezone: null,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'load'): void;
  (e: 'load-more'): void;
  (e: 'notification-click', n: NotificationItem): void;
  (e: 'read', n: NotificationItem): void;
  (e: 'delete', id: number): void;
  (e: 'delete-many', ids: number[]): void;
}>();

const open = computed({
  get: () => props.open,
  set: (v: boolean) => emit('update:open', v),
});

const selectionMode = ref(false);
const selectedIds = ref<Set<number>>(new Set());

function toggleSelected(id: number) {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
}

function isSelected(id: number): boolean {
  return selectedIds.value.has(id);
}

const selectedCount = computed(() => selectedIds.value.size);

const deleteOneDialogOpen = ref(false);
const pendingDeleteId = ref<number | null>(null);

function requestDeleteOne(id: number) {
  pendingDeleteId.value = id;
  deleteOneDialogOpen.value = true;
}

function confirmDeleteOne() {
  const id = pendingDeleteId.value;
  if (!id) return;
  deleteOneDialogOpen.value = false;
  pendingDeleteId.value = null;
  emit('delete', id);
}

const deleteManyDialogOpen = ref(false);
const pendingDeleteManyIds = ref<number[]>([]);

function requestDeleteMany(ids: number[]) {
  const clean = ids.filter((id) => Number.isFinite(id) && id > 0);
  if (clean.length === 0) return;
  pendingDeleteManyIds.value = clean;
  deleteManyDialogOpen.value = true;
}

function confirmDeleteMany() {
  const ids = pendingDeleteManyIds.value;
  if (!ids.length) return;
  deleteManyDialogOpen.value = false;
  pendingDeleteManyIds.value = [];
  emit('delete-many', ids);
}

const allSelected = computed(
  () =>
    props.notifications.length > 0 &&
    props.notifications.every((n) => selectedIds.value.has(n.id))
);

function toggleSelectAll() {
  if (allSelected.value) {
    selectedIds.value = new Set();
    return;
  }
  selectedIds.value = new Set(props.notifications.map((n) => n.id));
}

function exitSelectionMode() {
  selectionMode.value = false;
  selectedIds.value = new Set();
}

function onConfirmBulkDelete() {
  if (selectedCount.value === 0) return;
  requestDeleteMany(Array.from(selectedIds.value));
}

watch(
  () => props.notifications,
  (items) => {
    if (items.length === 0) exitSelectionMode();
    if (selectedIds.value.size === 0) return;
    const existing = new Set(items.map((n) => n.id));
    const filtered = new Set<number>();
    selectedIds.value.forEach((id) => {
      if (existing.has(id)) filtered.add(id);
    });
    if (filtered.size !== selectedIds.value.size) {
      selectedIds.value = filtered;
    }
  }
);

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) exitSelectionMode();
  }
);

function onScroll(e: Event) {
  const el = e.target as HTMLElement;
  if (!props.hasMore || props.loadingMore || props.loading || props.error || props.actionError) return;
  const threshold = 80;
  if (el.scrollHeight - el.scrollTop - el.clientHeight < threshold) {
    emit('load-more');
  }
}

</script>

<template>
  <HeaderDrawer
    v-model:open="open"
    title="Оповещения"
    :icon="Bell"
    :count="unreadCount"
    :subtitle="unreadCount ? 'Непрочитанные · ' + unreadCount : undefined"
    :loading="loading && !notifications.length"
    :error="error"
    :empty="!notifications.length && !hasMore"
    empty-text="Пока нет оповещений."
    @retry="emit('load')"
    @scroll="onScroll"
  >
    <template #toolbar>
      <div
        v-if="notifications.length && !error"
        class="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-4 py-1.5 sm:px-5"
      >
        <template v-if="selectionMode">
          <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              class="size-4 accent-foreground"
              :checked="allSelected"
              :indeterminate="selectedCount > 0 && !allSelected"
              :disabled="bulkDeleting"
              @change="toggleSelectAll"
            />
            Выбрать все
          </label>
          <Button variant="ghost" class="min-h-11 rounded-xl" :disabled="bulkDeleting" @click="exitSelectionMode">
            Отмена
          </Button>
        </template>
        <Button v-else variant="ghost" class="ml-auto min-h-11 rounded-xl" @click="selectionMode = true">
          <ListChecks aria-hidden="true" />
          Выбрать оповещения
        </Button>
      </div>
    </template>
    <ul class="grid gap-2.5">
      <li v-for="item in notifications" :key="item.id">
        <NotificationCard
          :item="item"
          :expanded="expandedId === item.id && !selectionMode"
          :selecting="selectionMode"
          :selected="isSelected(item.id)"
          :deleting="deletingId === item.id"
          :timezone="timezone"
          @expand="emit('notification-click', item)"
          @read="emit('read', item)"
          @select="toggleSelected(item.id)"
          @remove="requestDeleteOne(item.id)"
          @navigate="open = false"
        />
      </li>
    </ul>
    <Button
      v-if="hasMore"
      variant="outline"
      class="mt-3 min-h-11 w-full rounded-xl"
      :disabled="loadingMore"
      @click="emit('load-more')"
    >
      <Spinner v-if="loadingMore" class="size-4" />
      {{ loadingMore ? 'Загрузка…' : 'Показать ещё' }}
    </Button>
    <template #footer>
      <HistoryRetentionNote kind="notifications" class="border-t px-4 py-2" />
      <p v-if="actionError" role="alert" class="shrink-0 border-t bg-card px-4 py-2 text-sm text-destructive">
        {{ actionError }}
      </p>
      <div v-if="selectionMode" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-card px-4 py-2 sm:px-5">
        <span role="status" class="text-sm text-muted-foreground">Выбрано · {{ selectedCount }}</span>
        <Button
          variant="destructive"
          class="min-h-11 rounded-xl"
          :disabled="!selectedCount || bulkDeleting"
          @click="onConfirmBulkDelete"
        >
          <Spinner v-if="bulkDeleting" class="size-4" />
          <Trash2 v-else aria-hidden="true" />
          Удалить выбранные
        </Button>
      </div>
    </template>
  </HeaderDrawer>

  <ConfirmDialog
    class="reading-theme"
    :open="deleteOneDialogOpen"
    title="Удалить оповещение?"
    description="Это действие нельзя отменить."
    confirm-label="Удалить"
    cancel-label="Отмена"
    :loading="pendingDeleteId != null && deletingId === pendingDeleteId"
    confirm-variant="destructive"
    @update:open="(v) => { deleteOneDialogOpen = v; if (!v) pendingDeleteId = null; }"
    @confirm="confirmDeleteOne"
  />

  <ConfirmDialog
    class="reading-theme"
    :open="deleteManyDialogOpen"
    :title="`Удалить выбранные оповещения (${pendingDeleteManyIds.length})?`"
    description="Это действие нельзя отменить."
    confirm-label="Удалить"
    cancel-label="Отмена"
    :loading="bulkDeleting"
    confirm-variant="destructive"
    @update:open="(v) => { deleteManyDialogOpen = v; if (!v) pendingDeleteManyIds = []; }"
    @confirm="confirmDeleteMany"
  />
</template>
