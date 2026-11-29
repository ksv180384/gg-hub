<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Layers, Plus, Search } from '@lucide/vue';
import { io, type Socket } from 'socket.io-client';
import { Sortable } from 'sortablejs-vue3';
import { Badge, Button, Card, Input, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import {
  guildsApi,
  type Guild,
  type GuildRosterMember,
  type RaidApplicationItem,
  type RaidCompositionMemberPayload,
  type RaidDescendantUser,
  type RaidItem,
} from '@/shared/api/guildsApi';
import type { ApiError } from '@/shared/api/errors';
import { normalizeGuildRaidTree } from '@/shared/lib/normalizeGuildRaidTree';
import { toastError } from '@/shared/lib/toast';
import { RaidCompositionModal } from '@/widgets/raid-composition-modal';
import NotFoundPage from '@/pages/not-found/index.vue';
import RaidTreeItem from './RaidTreeItem.vue';
import RaidFormModal from './RaidFormModal.vue';
import ParentRaidUsersModal from './ParentRaidUsersModal.vue';
import RaidApplicationsModal from './RaidApplicationsModal.vue';
import RaidCharacterSelectModal from './RaidCharacterSelectModal.vue';

const props = defineProps<{ id: number }>();
const guildId = computed(() => props.id);
const guild = ref<Guild | null>(null);
const raids = ref<RaidItem[]>([]);
const roster = ref<GuildRosterMember[]>([]);
const loading = ref(true);
const guildRaidsAccessNotFound = ref(false);
const error = ref('');
const search = ref('');
const canFormRaid = computed(() => guild.value?.my_permission_slugs?.includes('formirovat-reidy') ?? false);
const canDeleteRaid = computed(() => guild.value?.my_permission_slugs?.includes('udaliat-reidy') ?? false);
const myCharacterIds = computed(() => guild.value?.my_characters?.map(character => character.id) ?? []);
const visibleRaids = computed(() => {
  const term = search.value.trim().toLowerCase();
  if (!term) return raids.value;
  function matching(nodes: RaidItem[]): RaidItem[] {
    return nodes.flatMap(node => {
      if ([node.name, node.leader?.name].some(value => value?.toLowerCase().includes(term))) return [node];
      const children = matching(node.children ?? []);
      return children.length ? [{ ...node, children }] : [];
    });
  }
  return matching(raids.value);
});

const treeSocketRef = ref<Socket | null>(null);
const lastTreeJoinedGuildId = ref<number | null>(null);
const treeUpdateTimer = ref<number | null>(null);
let listRequest = 0;
function pageFailure(cause: unknown) {
  const status = (cause as ApiError)?.status;
  guildRaidsAccessNotFound.value = status === 403 || status === 404;
  error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить рейды.';
}
async function loadRaids() {
  const request = ++listRequest;
  try {
    const items = await guildsApi.getGuildRaids(guildId.value);
    if (request === listRequest) {
      raids.value = normalizeGuildRaidTree(items);
      error.value = '';
    }
  } catch (cause) {
    if (request === listRequest) pageFailure(cause);
  }
}
async function loadRaidPage() {
  loading.value = true;
  error.value = '';
  try {
    const [settings, members] = await Promise.all([
      guildsApi.getGuildForSettings(guildId.value),
      guildsApi.getGuildRoster(guildId.value),
    ]);
    guild.value = settings;
    roster.value = members.members;
    await loadRaids();
  } catch (cause) {
    pageFailure(cause);
  } finally {
    loading.value = false;
  }
}

const formOpen = ref(false);
const editing = ref<RaidItem | null>(null);
const parentId = ref<number | null>(null);
function openCreate(id: number | null = null) {
  editing.value = null;
  parentId.value = id;
  formOpen.value = true;
}
function openEdit(raid: RaidItem) {
  editing.value = raid;
  parentId.value = null;
  formOpen.value = true;
}
function onSaved() {
  formOpen.value = false;
  void loadRaids();
}

const deleting = ref<RaidItem | null>(null);
const deleteOpen = ref(false);
const deleteBusy = ref(false);
const deleteError = ref('');
function openDelete(raid: RaidItem) {
  deleting.value = raid;
  deleteError.value = '';
  deleteOpen.value = true;
}
async function confirmDelete() {
  if (!deleting.value || deleteBusy.value) return;
  deleteBusy.value = true;
  deleteError.value = '';
  try {
    await guildsApi.deleteGuildRaid(guildId.value, deleting.value.id);
    deleteOpen.value = false;
    await loadRaids();
  } catch (cause) {
    deleteError.value = cause instanceof Error ? cause.message : 'Не удалось удалить рейд.';
  } finally {
    deleteBusy.value = false;
  }
}

const parentUsersRaid = ref<RaidItem | null>(null);
const parentUsers = ref<RaidDescendantUser[]>([]);
const parentUsersLoading = ref(false);
const parentUsersError = ref('');
const selectedRaid = ref<RaidItem | null>(null);
const compositionLoading = ref(false);
const compositionSaving = ref(false);
const compositionError = ref('');
let selectionRequest = 0;
async function selectRaid(raid: RaidItem) {
  const request = ++selectionRequest;
  if (raid.children?.length) {
    parentUsersRaid.value = raid;
    parentUsers.value = [];
    parentUsersLoading.value = true;
    parentUsersError.value = '';
    try {
      const users = await guildsApi.getRaidDescendantUsers(guildId.value, raid.id);
      if (request === selectionRequest) parentUsers.value = users;
    } catch (cause) {
      if (request === selectionRequest) parentUsersError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить участников.';
    } finally {
      if (request === selectionRequest) parentUsersLoading.value = false;
    }
    return;
  }
  selectedRaid.value = raid;
  compositionLoading.value = true;
  compositionError.value = '';
  try {
    const details = await guildsApi.getGuildRaid(guildId.value, raid.id);
    if (request === selectionRequest) selectedRaid.value = details;
  } catch (cause) {
    if (request === selectionRequest) compositionError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить состав.';
  } finally {
    if (request === selectionRequest) compositionLoading.value = false;
  }
}
function closeSelection() {
  ++selectionRequest;
  parentUsersRaid.value = null;
  selectedRaid.value = null;
}
async function saveComposition(members: RaidCompositionMemberPayload[]) {
  if (!selectedRaid.value || !canFormRaid.value || compositionSaving.value) return;
  compositionSaving.value = true;
  compositionError.value = '';
  try {
    selectedRaid.value = await guildsApi.setRaidComposition(guildId.value, selectedRaid.value.id, members);
    await loadRaids();
  } catch (cause) {
    compositionError.value = cause instanceof Error ? cause.message : 'Не удалось сохранить состав.';
  } finally {
    compositionSaving.value = false;
  }
}

const applicationsRaid = ref<RaidItem | null>(null);
const applications = ref<RaidApplicationItem[]>([]);
const applicationsLoading = ref(false);
const applicationsError = ref('');
const decidingApplicationId = ref<number | null>(null);
let applicationsRequest = 0;
async function openApplications(raid: RaidItem) {
  const request = ++applicationsRequest;
  applicationsRaid.value = raid;
  applications.value = [];
  applicationsLoading.value = true;
  applicationsError.value = '';
  try {
    const items = await guildsApi.getRaidApplications(guildId.value, raid.id);
    if (request === applicationsRequest) applications.value = items;
  } catch (cause) {
    if (request === applicationsRequest) applicationsError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить заявки.';
  } finally {
    if (request === applicationsRequest) applicationsLoading.value = false;
  }
}
async function decideApplication(id: number, decision: 'accept' | 'reject') {
  if (!applicationsRaid.value || decidingApplicationId.value != null) return;
  decidingApplicationId.value = id;
  applicationsError.value = '';
  try {
    await guildsApi.decideRaidApplication(guildId.value, applicationsRaid.value.id, id, decision);
    applications.value = applications.value.filter(application => application.id !== id);
    await loadRaids();
  } catch (cause) {
    applicationsError.value = cause instanceof Error ? cause.message : 'Не удалось обработать заявку.';
  } finally {
    decidingApplicationId.value = null;
  }
}
const applicationRaid = ref<RaidItem | null>(null);
const applicationSubmitting = ref(false);
const applicationError = ref('');
function startApplication(raid: RaidItem) {
  applicationRaid.value = raid;
  applicationError.value = '';
}
async function submitApplication(characterId: number) {
  if (!applicationRaid.value || applicationSubmitting.value) return;
  applicationSubmitting.value = true;
  applicationError.value = '';
  try {
    await guildsApi.submitRaidApplication(guildId.value, applicationRaid.value.id, characterId);
    applicationRaid.value = null;
    await loadRaids();
  } catch (cause) {
    applicationError.value = cause instanceof Error ? cause.message : 'Не удалось подать заявку.';
  } finally {
    applicationSubmitting.value = false;
  }
}

async function updateRecruitment(raid: RaidItem, isRecruiting: boolean) {
  try {
    await guildsApi.updateRaidRecruitment(guildId.value, raid.id, isRecruiting);
    await loadRaids();
  } catch (e) {
    toastError((e as Error)?.message ?? 'Не удалось изменить состояние набора.');
  }
}

function scheduleLoadRaidsFromSocket() {
  // Мягкая дедупликация событий (перетаскивание/массовые апдейты могут прислать несколько).
  if (treeUpdateTimer.value != null) return;
  treeUpdateTimer.value = window.setTimeout(async () => {
    treeUpdateTimer.value = null;
    await loadRaids();
  }, 150);
}

function connectTreeSocketIfNeeded() {
  if (import.meta.env.SSR) return;
  if (treeSocketRef.value) return;
  const rawEnv = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() ?? '';
  const syncOff = rawEnv === 'off' || rawEnv === 'false';
  if (syncOff) return;
  const explicitUrl = rawEnv;
  const socketUrlForIo = explicitUrl.length > 0 ? explicitUrl : undefined;
  treeSocketRef.value = io(socketUrlForIo, {
    transports: ['websocket', 'polling'],
    path: '/socket.io',
    autoConnect: true,
  });

  treeSocketRef.value.on('connect', () => {
    joinRaidsTreeRoom();
  });

  treeSocketRef.value.on('disconnect', () => {
    lastTreeJoinedGuildId.value = null;
  });

  treeSocketRef.value.on('raids-tree:updated', (msg: { guildId?: unknown }) => {
    const gid = Number(msg?.guildId);
    if (!Number.isFinite(gid) || gid <= 0) return;
    if (gid !== guildId.value) return;
    scheduleLoadRaidsFromSocket();
  });
}

function joinRaidsTreeRoom() {
  const s = treeSocketRef.value;
  if (!s?.connected) return;
  const gid = guildId.value;
  if (!Number.isFinite(gid) || gid <= 0) return;
  if (lastTreeJoinedGuildId.value === gid) return;
  if (lastTreeJoinedGuildId.value != null) {
    s.emit('raids-tree:leave', { guildId: lastTreeJoinedGuildId.value });
  }
  s.emit('raids-tree:join', { guildId: gid });
  lastTreeJoinedGuildId.value = gid;
}

function leaveRaidsTreeRoom() {
  const s = treeSocketRef.value;
  const joined = lastTreeJoinedGuildId.value;
  if (!s || joined == null) return;
  s.emit('raids-tree:leave', { guildId: joined });
  lastTreeJoinedGuildId.value = null;
}

/** Все id в поддереве рейда (включая сам рейд). Для проверки цикла при переносе. */
function getDescendantIds(items: RaidItem[], targetId: number): Set<number> {
  const result = new Set<number>();
  function walk(list: RaidItem[]): boolean {
    for (const r of list) {
      if (r.id === targetId) {
        collect(r);
        return true;
      }
      if (r.children?.length && walk(r.children)) return true;
    }
    return false;
  }
  function collect(r: RaidItem) {
    result.add(r.id);
    r.children?.forEach((c) => collect(c));
  }
  walk(items);
  return result;
}

const dragSaving = ref(false);
const draggingRaid = ref(false);
/** Ключ корневого Sortable: после дропа увеличиваем, чтобы пересоздать список и убрать дубликат. */
const raidSortableKey = ref(0);

/** Находит рейд в дереве по id и удаляет из массива, возвращает найденный рейд или null. */
function findAndRemoveRaid(items: RaidItem[], raidId: number): RaidItem | null {
  const i = items.findIndex((r) => r.id === raidId);
  if (i !== -1) {
    const [removed] = items.splice(i, 1);
    return removed ?? null;
  }
  for (const r of items) {
    if (r.children) {
      const found = findAndRemoveRaid(r.children, raidId);
      if (found) return found;
    }
  }
  return null;
}

/** Находит рейд по id в дереве (без удаления). */
function findRaidInTree(items: RaidItem[], raidId: number): RaidItem | null {
  for (const r of items) {
    if (r.id === raidId) return r;
    if (r.children) {
      const found = findRaidInTree(r.children, raidId);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Определяет parent_id списка, в который дропнули элемент (Sortable передаёт контейнер списка).
 * Используем closest: корневой список обёрнут в ul с data-parent-id="".
 */
function resolveRaidDropParentId(sortableListEl: HTMLElement): number | null {
  const marked = sortableListEl.closest('[data-parent-id]') as HTMLElement | null;
  if (!marked) {
    return null;
  }
  const raw = marked.getAttribute('data-parent-id');
  if (raw === null || raw === '') {
    return null;
  }
  const n = Number(raw);
  return Number.isInteger(n) ? n : null;
}

/** Обработчик дропа рейда (sortablejs-vue3 передаёт событие с item, to и from). */
async function handleRaidDrop(evt: { item: HTMLElement; to: HTMLElement; from?: HTMLElement }) {
  const movedRaidId = Number(evt.item.getAttribute('data-raid-id'));
  if (!Number.isInteger(movedRaidId) || !canFormRaid.value || search.value.trim()) return;
  const toEl = evt.to as HTMLElement;
  const parentId = resolveRaidDropParentId(toEl);
  const descendantIds = getDescendantIds(raids.value, movedRaidId);
  if (parentId !== null && descendantIds.has(parentId)) {
    await loadRaids();
    return;
  }
  const raidIdsInOrder = Array.from(toEl.children)
    .filter((el): el is HTMLElement => el instanceof HTMLElement && el.hasAttribute('data-raid-id'))
    .map((el) => Number(el.getAttribute('data-raid-id')))
    .filter((id) => Number.isInteger(id));
  if (raidIdsInOrder.length === 0) return;

  // Сразу обновляем дерево: убираем рейд из источника и вставляем в целевой список, чтобы не было дубликата до loadRaids()
  const movedRaid = findAndRemoveRaid(raids.value, movedRaidId);
  if (movedRaid) {
    const parent = parentId === null ? null : findRaidInTree(raids.value, parentId);
    const currentList = parentId === null ? raids.value : (parent?.children ?? []);
    const byId = new Map<number, RaidItem>();
    for (const r of currentList) byId.set(r.id, r);
    byId.set(movedRaid.id, movedRaid);
    const ordered = raidIdsInOrder.map((id) => byId.get(id)).filter((r): r is RaidItem => r != null);
    ordered.forEach((r, index) => {
      r.parent_id = parentId;
      r.sort_order = index;
    });
    if (parentId === null) {
      raids.value = ordered;
    } else if (parent) {
      parent.children = ordered;
    }
    raids.value = normalizeGuildRaidTree(raids.value);
    // Пересоздаём корневой Sortable, иначе он не обновляет DOM и элемент остаётся в двух местах
    raidSortableKey.value++;
  }

  dragSaving.value = true;
  try {
    await Promise.all(
      raidIdsInOrder.map((raidId, index) =>
        guildsApi.updateGuildRaid(guildId.value, raidId, {
          parent_id: parentId,
          sort_order: index,
        })
      )
    );
    await loadRaids();
  } catch (cause) {
    toastError(cause instanceof Error ? cause.message : 'Не удалось переместить рейд.');
    await loadRaids();
  } finally {
    dragSaving.value = false;
  }
}

function onRaidSortEnd(evt: { item: HTMLElement; to: HTMLElement; from?: HTMLElement }) {
  draggingRaid.value = false;
  void handleRaidDrop(evt);
}

/** Для каждого рейда — сумма участников (своих + всех дочерних рекурсивно). */
const raidTotalMembers = computed(() => {
  const map = new Map<number, number>();
  function walk(items: RaidItem[]): void {
    for (const r of items) {
      if (r.children?.length) walk(r.children);
      const childSum = r.children?.length
        ? r.children.reduce((acc, c) => acc + (map.get(c.id) ?? 0), 0)
        : 0;
      map.set(r.id, (r.members_count ?? 0) + childSum);
    }
  }
  walk(raids.value);
  return map;
});

const raidSortableOptions = computed(() => ({
  group: 'raids',
  draggable: '[data-raid-id]',
  animation: 200,
  handle: '.raid-drag-handle',
  ghostClass: 'raid-drag-ghost',
  chosenClass: 'raid-drag-chosen',
  dragClass: 'raid-drag-drag',
  /** Ось списка — без неё swapThreshold может не применяться. */
  direction: 'vertical',
  /** Зона обмена от краёв: смена местами только когда курсор пересёк больше половины элемента (0.5 = 50%). */
  swapThreshold: 0.5,
  /** Зоны от краёв элемента, а не от центра — нужно перетащить дальше, чтобы сработала смена. */
  invertSwap: true,
  disabled: !canFormRaid.value || dragSaving.value || !!search.value.trim(),
}));


const totalsById = computed(() => Object.fromEntries(raidTotalMembers.value));
onMounted(() => {
  if (!Number.isSafeInteger(props.id) || props.id < 1) {
    guildRaidsAccessNotFound.value = true;
    return;
  }
  void loadRaidPage();
  connectTreeSocketIfNeeded();
});
onUnmounted(() => {
  if (treeUpdateTimer.value != null) window.clearTimeout(treeUpdateTimer.value);
  leaveRaidsTreeRoom();
  treeSocketRef.value?.disconnect();
});
</script>

<template>
  <NotFoundPage v-if="guildRaidsAccessNotFound" />
  <JournalFeed v-else aria-labelledby="raid-directory">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 id="raid-directory" class="text-2xl font-semibold tracking-tight sm:text-3xl">Рейды · Группы · КП</h1>
      <Button v-if="canFormRaid" @click="openCreate()"><Plus aria-hidden="true" /> Добавить рейд</Button>
    </header>
    <HistoryRetentionNote kind="raids" />
    <Card v-if="loading" role="status" class="grid gap-3 rounded-2xl p-5 shadow-none">
      <span class="sr-only">Загрузка рейдов…</span>
      <Skeleton class="h-5 w-1/3" />
      <Skeleton class="h-16 w-full" />
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
      <p role="alert">{{ error }}</p>
      <Button variant="outline" size="sm" @click="loadRaidPage">Повторить</Button>
    </Card>
    <Card v-else-if="!raids.length" class="grid justify-items-center gap-3 rounded-2xl p-8 text-muted-foreground shadow-none">
      <Layers aria-hidden="true" />
      <p role="status">Рейдов пока нет.</p>
    </Card>
    <section v-else aria-labelledby="raid-structure" class="grid min-w-0 gap-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <h2 id="raid-structure" class="text-lg font-semibold tracking-tight">Структура рейдов</h2>
          <Badge variant="secondary" class="rounded-full tabular-nums">{{ raidTotalMembers.size }}</Badge>
        </div>
        <label class="relative w-full sm:w-72">
          <Search aria-hidden="true" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="search" type="search" aria-label="Поиск рейдов" placeholder="Найти рейд или лидера" class="pl-9" />
        </label>
      </div>
      <Sortable
        v-if="visibleRaids.length"
        :key="raidSortableKey + ':' + !!search.trim()"
        :list="visibleRaids"
        item-key="id"
        tag="ul"
        data-parent-id=""
        aria-label="Дерево рейдов"
        class="raid-directory grid min-w-0 gap-2"
        :data-moving="draggingRaid || undefined"
        @start="draggingRaid = true"
        :options="raidSortableOptions"
        @end="onRaidSortEnd"
      >
        <template #item="{ element }">
          <RaidTreeItem
            :raid="element"
            :depth="0"
            :total-members="raidTotalMembers.get(element.id) ?? 0"
            :raid-total-members-map="totalsById"
            :can-edit="canFormRaid"
            :can-delete="canDeleteRaid"
            :my-character-ids="myCharacterIds"
            :selected-raid-id="selectedRaid?.id ?? parentUsersRaid?.id"
            :sortable-options="raidSortableOptions"
            :sortable-key="raidSortableKey"
            @add-child="openCreate"
            @edit="openEdit"
            @delete="openDelete"
            @select="selectRaid"
            @recruitment="updateRecruitment"
            @applications="openApplications"
            @apply="startApplication"
            @sort-start="draggingRaid = true"
            @sort-end="onRaidSortEnd"
          />
        </template>
        <template #footer>
          <li v-show="draggingRaid" class="rounded-xl border border-dashed py-2 text-center text-xs text-muted-foreground">
            Переместить на верхний уровень
          </li>
        </template>
      </Sortable>
      <Card v-else class="grid justify-items-center gap-3 rounded-2xl p-6 shadow-none">
        <p role="status" class="text-sm text-muted-foreground">Рейды не найдены.</p>
        <Button size="sm" variant="outline" @click="search = ''">Сбросить поиск</Button>
      </Card>
    </section>

    <RaidFormModal
      v-if="formOpen"
      :guild-id="guildId"
      :raid="editing"
      :parent-id="parentId"
      :raids="raids"
      :roster="roster"
      @close="formOpen = false"
      @saved="onSaved"
    />
    <ConfirmDialog
      v-model:open="deleteOpen"
      class="reading-theme"
      title="Удалить рейд?"
      confirm-label="Удалить"
      :loading="deleteBusy"
      @confirm="confirmDelete"
    >
      <template #description>
        <span class="wrap-anywhere">Рейд «{{ deleting?.name }}» и все его подрейды будут удалены.</span>
        <span v-if="deleteError" role="alert" class="mt-2 block text-destructive">{{ deleteError }}</span>
      </template>
    </ConfirmDialog>
    <ParentRaidUsersModal
      v-if="parentUsersRaid"
      open
      :raid-name="parentUsersRaid.name"
      :users="parentUsers"
      :loading="parentUsersLoading"
      :error="parentUsersError"
      @close="closeSelection"
      @retry="selectRaid(parentUsersRaid)"
    />
    <RaidApplicationsModal
      v-if="applicationsRaid"
      open
      :raid-name="applicationsRaid.name"
      :applications="applications"
      :loading="applicationsLoading"
      :deciding-id="decidingApplicationId"
      :error="applicationsError"
      @close="applicationsRaid = null"
      @retry="openApplications(applicationsRaid)"
      @accept="decideApplication($event, 'accept')"
      @reject="decideApplication($event, 'reject')"
    />
    <RaidCharacterSelectModal
      v-if="applicationRaid"
      open
      :raid-name="applicationRaid.name"
      :characters="guild?.my_characters ?? []"
      :submitting="applicationSubmitting"
      :error="applicationError"
      @close="applicationRaid = null"
      @select="submitApplication"
    />
    <RaidCompositionModal
      v-if="selectedRaid"
      :raid="selectedRaid"
      :roster="roster"
      :party-size="guild?.game?.party_size ?? 5"
      :guild-id="guildId"
      :loading="compositionLoading"
      :saving="compositionSaving"
      :error="compositionError"
      :readonly="!canFormRaid"
      @close="closeSelection"
      @retry="selectRaid(selectedRaid)"
      @save="saveComposition"
    />
  </JournalFeed>
</template>

<style scoped>
.raid-directory[data-moving] :deep(.raid-tree-children:empty) {
  min-height: 1.75rem;
  border: 1px dashed var(--border);
  border-radius: 0.5rem;
}

:deep(.raid-drag-ghost) {
  opacity: 0.5;
}

:deep(.raid-drag-chosen > .raid-tree-children) {
  visibility: hidden;
}
</style>
