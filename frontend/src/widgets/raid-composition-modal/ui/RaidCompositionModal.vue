<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { ArrowLeft, Search, Users, X } from '@lucide/vue';
import { DialogTitle } from 'radix-vue';
import { io, type Socket } from 'socket.io-client';
import type { GuildRosterMember, RaidCompositionMemberPayload, RaidItem, RaidMemberItem } from '@/shared/api/guildsApi';
import { Avatar, Button, Input } from '@/shared/ui';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import RaidMemberLabel from './RaidMemberLabel.vue';
import RaidPartyCard from './RaidPartyCard.vue';
import { groupForSlot, groupsPerPage, raidBoardColumns, slotsInGroup } from './raidPartySlots';

const props = defineProps<{
  guildId: number;
  raid: RaidItem;
  roster: GuildRosterMember[];
  partySize: number;
  loading: boolean;
  saving: boolean;
  readonly: boolean;
  error: string;
}>();
const emit = defineEmits<{
  close: [];
  retry: [];
  save: [members: RaidCompositionMemberPayload[]];
}>();

const members = ref<RaidMemberItem[]>([]);
const views = [
  { label: 'Все группы', occupied: false },
  { label: 'Занятые', occupied: true },
];
const occupiedOnly = ref(props.readonly);
const rosterOpen = ref(false);
const board = ref<HTMLElement | null>(null);
const focusedSlot = ref(0);
const target = ref<number | null>(null);
const chosen = ref<number | null>(null);
const dragged = ref<number | null>(null);
const query = ref('');
const picker = ref<HTMLElement | null>(null);
const lastChange = ref<{ id: number; slot: number | null } | null>(null);
const editable = computed(() =>
  !props.readonly && !props.loading && !props.saving && Array.isArray(props.raid.members) &&
  (!props.error || lastChange.value != null)
);
const size = computed(() => Math.max(1, Math.min(50, props.partySize || 5)));
const classesByCharacter = computed(() => new Map(props.roster.map(member => [
  member.character_id,
  member.game_classes ?? [],
])));
const occupants = computed(() => {
  const map = new Map<number, RaidMemberItem>();
  for (const member of members.value) {
    if (member.slot_index != null) map.set(member.slot_index, member);
  }
  return map;
});
const unassigned = computed(() => members.value.filter(member => member.slot_index == null));
const groups = computed(() => {
  const numbers = new Set<number>();
  if (!occupiedOnly.value) {
    for (let n = 1; n <= groupsPerPage(size.value); n++) numbers.add(n);
  }
  for (const slot of occupants.value.keys()) numbers.add(groupForSlot(slot, size.value));
  return [...numbers].sort((a, b) => a - b).map(number => ({
    number,
    slots: slotsInGroup(number, size.value),
  }));
});
const tabSlot = computed(() => {
  const number = groupForSlot(focusedSlot.value, size.value);
  if (groups.value.some(group => group.number === number)) return focusedSlot.value;
  return groups.value[0]?.slots[0] ?? null;
});

const candidates = computed(() => {
  const entries = new Map(props.roster.map(member => [member.character_id, {
    id: member.character_id,
    name: member.name,
    avatar: member.avatar_url,
    shadow: member.is_shadow,
  }]));
  for (const member of members.value) {
    if (!entries.has(member.character_id)) {
      entries.set(member.character_id, { id: member.character_id, name: member.name, avatar: null, shadow: false });
    }
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
});
const byCharacter = computed(() => new Map(members.value.map(member => [member.character_id, member])));
const selectedName = computed(() => candidates.value.find(person => person.id === chosen.value)?.name ?? '');
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase();
  return candidates.value.filter(person =>
    person.name.toLowerCase().includes(term) && (target.value != null || !byCharacter.value.has(person.id)));
});
const targetLabel = computed(() => {
  if (target.value == null) return '';
  const number = groupForSlot(target.value, size.value);
  const position = slotsInGroup(number, size.value).indexOf(target.value) + 1;
  return `Группа ${number} · место ${position}`;
});

function resetSelection() {
  chosen.value = null;
  target.value = null;
  rosterOpen.value = false;
}
watch(() => props.raid.members, next => {
  members.value = next ?? [];
  lastChange.value = null;
  resetSelection();
}, { immediate: true });

function change(id: number, slot: number | null) {
  if (!editable.value || !candidates.value.some(person => person.id === id)) return;
  const previous = byCharacter.value.get(id);
  if (slot == null && !previous) return;
  if (slot != null && previous?.slot_index === slot) {
    resetSelection();
    return;
  }
  const payload = members.value.filter(member => member.character_id !== id).map(member => ({
    character_id: member.character_id,
    slot_index: slot != null && member.slot_index === slot ? previous?.slot_index ?? null : member.slot_index ?? null,
  }));
  if (slot != null) payload.push({ character_id: id, slot_index: slot });
  lastChange.value = { id, slot };
  emit('save', payload);
}

async function chooseSlot(slot: number) {
  if (!editable.value) return;
  if (chosen.value != null) {
    change(chosen.value, slot);
    return;
  }
  focusedSlot.value = slot;
  target.value = slot;
  await openRoster();
}
function chooseCharacter(id: number) {
  if (!editable.value) return;
  if (target.value != null) {
    change(id, target.value);
  } else {
    chosen.value = id;
    rosterOpen.value = false;
    focusBoard();
  }
}
async function openRoster() {
  rosterOpen.value = true;
  query.value = '';
  await nextTick();
  if (window.matchMedia('(min-width: 768px)').matches) {
    picker.value?.querySelector('input')?.focus({ preventScroll: true });
  }
}
function focusBoard() {
  void nextTick(() => board.value?.querySelector<HTMLButtonElement>('.slot-person[tabindex="0"]')?.focus({ preventScroll: true }));
}

function moveFocus(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLButtonElement) || !event.target.matches('.slot-person') || !board.value) return;
  const index = groups.value.findIndex(group => group.number === groupForSlot(focusedSlot.value, size.value));
  const group = groups.value[index];
  if (!group) return;
  const columns = getComputedStyle(board.value).gridTemplateColumns.split(' ').length;
  let next = index;
  let row = group.slots.indexOf(focusedSlot.value);
  switch (event.key) {
    case 'ArrowLeft':
      next--;
      break;
    case 'ArrowRight':
      next++;
      break;
    case 'ArrowUp':
      if (--row < 0) {
        next -= columns;
        row = (groups.value[next]?.slots.length ?? 1) - 1;
      }
      break;
    case 'ArrowDown':
      if (++row === group.slots.length) {
        next += columns;
        row = 0;
      }
      break;
    default: return;
  }
  event.preventDefault();
  const slots = groups.value[next]?.slots;
  if (!slots) return;
  const slot = slots[Math.min(row, slots.length - 1)];
  board.value.querySelector<HTMLButtonElement>(`[data-slot-index="${slot}"] .slot-person`)?.focus();
}

function drag(event: DragEvent, id: number) {
  if (!editable.value || !event.dataTransfer) return;
  event.dataTransfer.setData('text/plain', String(id));
  event.dataTransfer.effectAllowed = 'move';
  dragged.value = id;
}
function drop(slot: number | null) {
  if (dragged.value != null) change(dragged.value, slot);
  dragged.value = null;
}
function retry() {
  if (lastChange.value) change(lastChange.value.id, lastChange.value.slot);
  else emit('retry');
}

let socket: Socket | undefined;
onMounted(() => {
  const url = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim();
  if (url === 'off' || url === 'false') return;
  socket = io(url || undefined, { transports: ['websocket', 'polling'], path: '/socket.io' });
  socket.on('connect', () => socket?.emit('raid:join', { guildId: props.guildId, raidId: props.raid.id }));
  socket.on('raid:updated', (event: { guildId: number; raidId: number; raid?: RaidItem }) => {
    if (Number(event.guildId) === props.guildId && Number(event.raidId) === props.raid.id && event.raid?.members) {
      members.value = event.raid.members;
    }
  });
});
onUnmounted(() => socket?.disconnect());
</script>

<template>
  <ResponsiveModal
    open
    size="workspace"
    flush
    :dismissible="!saving"
    :aria-describedby="undefined"
    class="reading-theme flex h-[90dvh] flex-col overflow-hidden!"
    @update:open="!$event && emit('close')"
  >
    <header class="flex shrink-0 items-center justify-between gap-3 border-b px-3 py-2.5 sm:px-5">
      <div class="min-w-0">
        <DialogTitle class="text-xs font-medium text-muted-foreground">Состав рейда</DialogTitle>
        <p class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">{{ raid.name }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button
          v-if="!readonly && !loading && raid.members"
          variant="outline"
          size="sm"
          class="md:hidden"
          :disabled="saving"
          @click="rosterOpen ? resetSelection() : openRoster()"
        >
          <component :is="rosterOpen ? ArrowLeft : Users" aria-hidden="true" />
          {{ rosterOpen ? 'К группам' : 'Состав гильдии' }}
        </Button>
        <Button variant="ghost" size="icon" aria-label="Закрыть окно" :disabled="saving" @click="emit('close')">
          <X aria-hidden="true" />
        </Button>
      </div>
    </header>

    <p v-if="loading" role="status" class="p-4 text-sm text-muted-foreground">Загрузка состава…</p>
    <div v-if="error" class="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
      <p role="alert" class="flex-1 text-sm text-destructive">{{ error }}</p>
      <Button size="sm" variant="outline" :disabled="saving" @click="retry">Повторить</Button>
    </div>
    <div
      v-if="!loading && raid.members"
      class="raid-layout"
      :class="{ 'is-readonly': readonly, 'roster-open': rosterOpen }"
    >
      <aside
        v-if="!readonly"
        ref="picker"
        aria-labelledby="raid-picker"
        class="raid-roster"
        :class="{ 'is-drop-zone': dragged != null && byCharacter.has(dragged) }"
        @dragover="dragged != null && $event.preventDefault()"
        @drop.prevent="drop(null)"
      >
        <div class="grid shrink-0 gap-2 px-3 pt-3 pb-2">
          <div class="flex items-center justify-between gap-1">
            <h3 id="raid-picker" class="text-sm font-semibold">{{ target != null ? 'Выбор персонажа' : 'Состав гильдии' }}</h3>
            <Button v-if="target != null" size="sm" variant="ghost" class="hidden md:inline-flex" @click="resetSelection">Назад</Button>
          </div>
          <p v-if="target != null" class="text-xs text-muted-foreground">{{ targetLabel }}</p>
          <label class="relative">
            <Search aria-hidden="true" class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="query" type="search" class="pl-8" aria-label="Поиск персонажа" placeholder="Найти персонажа" />
          </label>
          <p v-if="target != null && occupants.has(target)" class="text-xs text-muted-foreground wrap-anywhere">
            При замене {{ occupants.get(target)!.name }} займёт прежнее место выбранного персонажа или останется без места.
          </p>
          <p v-if="dragged != null && byCharacter.has(dragged)" class="text-xs font-medium">Отпустите здесь, чтобы убрать из рейда.</p>
        </div>
        <ul class="min-h-0 overflow-y-auto overscroll-contain px-2 pb-3">
          <li v-for="person in filtered" :key="person.id">
            <button
              type="button"
              :disabled="saving"
              :draggable="!saving"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent"
              :class="{ 'bg-accent': chosen === person.id }"
              @click="chooseCharacter(person.id)"
              @dragstart="drag($event, person.id)"
              @dragend="dragged = null"
            >
              <Avatar :src="person.avatar || undefined" :fallback="person.name.slice(0, 1)" class="size-7 shrink-0" alt="" aria-hidden="true" />
              <span class="grid min-w-0">
                <RaidMemberLabel
                  :name="person.name"
                  :classes="classesByCharacter.get(person.id)"
                  class="text-sm font-medium"
                />
                <span v-if="byCharacter.has(person.id)" class="text-xs text-muted-foreground">
                  {{ byCharacter.get(person.id)?.slot_index == null ? 'Без места' : 'Группа ' + groupForSlot(byCharacter.get(person.id)!.slot_index!, size) }}
                </span>
                <span v-else-if="person.shadow" class="text-xs text-muted-foreground">Без аккаунта</span>
              </span>
            </button>
          </li>
          <li v-if="!filtered.length" class="px-1 py-2 text-sm text-muted-foreground">{{ query ? 'Персонажи не найдены.' : 'Свободных персонажей нет.' }}</li>
        </ul>
      </aside>

      <div class="raid-groups">
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-4">
          <p class="text-sm font-medium">Участники <span class="ml-1 tabular-nums text-muted-foreground">{{ members.length }}</span></p>
          <div role="group" aria-label="Вид сетки" class="flex rounded-lg border bg-muted/40 p-0.5">
            <button
              v-for="view in views"
              :key="view.label"
              type="button"
              class="rounded-md px-2.5 py-1 text-xs"
              :class="occupiedOnly === view.occupied ? 'bg-card font-semibold shadow-sm' : 'text-muted-foreground hover:text-foreground'"
              :aria-pressed="occupiedOnly === view.occupied"
              @click="occupiedOnly = view.occupied"
            >
              {{ view.label }}
            </button>
          </div>
        </div>
        <div v-if="!readonly" class="flex min-h-8 shrink-0 items-center justify-between gap-2 px-3 py-1.5 text-xs text-muted-foreground sm:px-4">
          <span v-if="saving" role="status">Сохранение состава…</span>
          <template v-else-if="chosen != null">
            <span role="status" class="font-medium text-foreground wrap-anywhere">Выберите место для персонажа «{{ selectedName }}»</span>
            <Button size="sm" variant="ghost" class="h-6" @click="resetSelection">Отмена</Button>
          </template>
          <template v-else>
            <span class="hidden md:inline">Перетащите персонажа из списка в нужное место.</span>
            <span class="md:hidden">Выберите персонажа в составе гильдии или нажмите на место.</span>
          </template>
        </div>
        <section v-if="unassigned.length" aria-label="Без места" class="unassigned">
          <span class="text-xs font-medium text-muted-foreground">Без места</span>
          <div v-for="member in unassigned" :key="member.character_id" class="inline-flex max-w-full items-center rounded-md border bg-card">
            <component
              :is="readonly ? 'span' : 'button'"
              :type="readonly ? undefined : 'button'"
              class="min-w-0 px-2 py-1 text-start text-xs font-medium"
              :class="{ 'hover:underline': !readonly }"
              :disabled="readonly ? undefined : saving"
              :draggable="!readonly && !saving"
              @click="!readonly && chooseCharacter(member.character_id)"
              @dragstart="!readonly && drag($event, member.character_id)"
              @dragend="dragged = null"
            >
              <RaidMemberLabel
                :name="member.name"
                :classes="classesByCharacter.get(member.character_id)"
                :focusable-icons="readonly"
              />
            </component>
            <Button
              v-if="!readonly"
              size="icon"
              variant="ghost"
              class="size-6"
              :aria-label="'Убрать из рейда — ' + member.name"
              :disabled="saving"
              @click="change(member.character_id, null)"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </section>

        <div class="raid-canvas">
          <div
            v-if="groups.length"
            ref="board"
            class="party-board"
            :class="{ 'occupied-board': occupiedOnly }"
            :style="{ '--board-columns': raidBoardColumns }"
            @keydown="moveFocus"
          >
            <RaidPartyCard
              v-for="group in groups"
              :key="group.number"
              :number="group.number"
              :slots="group.slots"
              :occupants="occupants"
              :classes-by-character="classesByCharacter"
              :target="target"
              :tab-slot="tabSlot"
              :readonly="readonly"
              :busy="saving"
              @choose="chooseSlot"
              @focus="focusedSlot = $event"
              @remove="change($event, null)"
              @drag="drag"
              @drop="drop"
              @end="dragged = null"
            />
          </div>
          <p v-else role="status" class="p-3 text-sm text-muted-foreground">
            {{ members.length ? 'Участники пока не распределены по группам.' : 'В рейде пока нет участников.' }}
          </p>
        </div>
      </div>
    </div>
  </ResponsiveModal>
</template>

<style scoped>
.raid-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-height: 0;
}

.raid-roster,
.raid-groups {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.raid-roster {
  background: var(--card);
}

.raid-roster.is-drop-zone {
  box-shadow: inset 0 0 0 2px var(--ring);
}

.unassigned {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  max-height: 5.5rem;
  padding: 0.4rem 0.75rem;
  overflow-y: auto;
  border-bottom: 1px solid var(--border);
}

.raid-canvas {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0.75rem;
  overscroll-behavior: contain;
  background: var(--background);
}

.party-board {
  --party-width: 8.5rem;
  display: grid;
  align-items: start;
  gap: 0.75rem 0.25rem;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--party-width)), 1fr));
}

@media (max-width: 767px) {
  .raid-roster,
  .roster-open .raid-groups {
    display: none;
  }

  .roster-open .raid-roster {
    display: flex;
  }
}

@media (min-width: 768px) {
  .raid-layout:not(.is-readonly) {
    grid-template-columns: clamp(12rem, 17vw, 16rem) minmax(0, 1fr);
  }

  .raid-roster {
    border-inline-end: 1px solid var(--border);
  }

  .party-board {
    --party-width: 10.125rem;
  }

  .party-board:not(.occupied-board) {
    grid-template-columns: repeat(var(--board-columns), var(--party-width));
    width: max-content;
  }
}
</style>
