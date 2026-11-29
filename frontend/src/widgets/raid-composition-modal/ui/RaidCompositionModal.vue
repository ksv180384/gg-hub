<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core';
import { DialogTitle } from 'radix-vue';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import {
  ref,
  computed,
  watch,
  onMounted,
  onUnmounted,
} from 'vue';
import { Button, Input } from '@/shared/ui';
import type {
  RaidItem,
  RaidMemberItem,
  GuildRosterMember,
  RaidCompositionMemberPayload,
} from '@/shared/api/guildsApi';
import { io, type Socket } from 'socket.io-client';

const props = defineProps<{
  open: boolean;
  raid: RaidItem | null;
  roster: GuildRosterMember[];
  partySize: number;
  guildId: number;
  saving?: boolean;
  /** Только просмотр (без перетаскивания и сохранения состава). */
  readonly?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save', members: RaidCompositionMemberPayload[]): void;
}>();

/** Участник с локальным slot_index (в пуле или в ячейке). */
interface MemberSlot {
  character_id: number;
  name: string;
  slot_index: number | null;
}

const searchQuery = ref('');
const members = ref<MemberSlot[]>([]);
const draggedCharacterId = ref<number | null>(null);
const dragOverSlotIndex = ref<number | null>(null);
const dragOverRoster = ref(false);
const rosterDropZoneRef = ref<HTMLElement | null>(null);
const socketRef = ref<Socket | null>(null);
const lastJoined = ref<{ guildId: number; raidId: number } | null>(null);
const pendingRemoteMembers = ref<MemberSlot[] | null>(null);

const rosterPanelOpen = ref(false);
const isMobile = useMediaQuery('(max-width: 767px)');
const selectedForSlot = ref<number | null>(null);

watch(isMobile, () => {
  rosterPanelOpen.value = false;
  selectedForSlot.value = null;
});

/** Сетка 100×100 ячеек. */
const GRID_COLUMNS = 20;
const GRID_ROWS = 50;
const totalSlots = computed(() => GRID_COLUMNS * GRID_ROWS);

/** Блок — группа из partySize строк (одна пати). В каждом блоке отступ после последней строки. */
const partyColumns = computed(() => {
  const partySize = Math.max(1, props.partySize);
  const list: { partyIndex: number; blocks: number[][] }[] = [];
  for (let c = 0; c < GRID_COLUMNS; c++) {
    const blocks: number[][] = [];
    for (let r = 0; r < GRID_ROWS; r += partySize) {
      const block: number[] = [];
      for (let i = 0; i < partySize && r + i < GRID_ROWS; i++) {
        block.push(c * GRID_ROWS + r + i);
      }
      blocks.push(block);
    }
    list.push({ partyIndex: c, blocks });
  }
  return list;
});

watch(
  () => [props.open, props.raid],
  () => {
    if (props.open && props.raid?.members) {
      members.value = props.raid.members.map((m: RaidMemberItem) => ({
        character_id: m.character_id,
        name: m.name,
        slot_index: m.slot_index ?? null,
      }));
    } else {
      members.value = [];
    }
    searchQuery.value = '';
    selectedForSlot.value = null;
    draggedCharacterId.value = null;
    dragOverSlotIndex.value = null;
    dragOverRoster.value = false;
    pendingRemoteMembers.value = null;
    rosterPanelOpen.value = false;
  },
  { immediate: true }
);

function connectSocketIfNeeded() {
  if (import.meta.env.SSR) return;
  if (socketRef.value) return;
  const rawEnv = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() ?? '';
  const syncOff = rawEnv === 'off' || rawEnv === 'false';
  if (syncOff) return;
  const explicitUrl = rawEnv;
  const socketUrlForIo = explicitUrl.length > 0 ? explicitUrl : undefined;
  socketRef.value = io(socketUrlForIo, {
    transports: ['websocket', 'polling'],
    path: '/socket.io',
    autoConnect: true,
  });

  socketRef.value.on('raid:updated', (msg: { guildId?: unknown; raidId?: unknown; raid?: unknown }) => {
    const raidId = Number(msg?.raidId);
    const guildId = Number(msg?.guildId);
    if (!Number.isFinite(raidId) || !Number.isFinite(guildId)) return;
    if (guildId !== props.guildId) return;
    if (props.raid?.id !== raidId) return;
    const raid = msg?.raid as RaidItem | null | undefined;
    if (!raid?.members) return;
    const nextMembers: MemberSlot[] = raid.members.map((m: RaidMemberItem) => ({
      character_id: m.character_id,
      name: m.name,
      slot_index: m.slot_index ?? null,
    }));
    if (draggedCharacterId.value != null) {
      pendingRemoteMembers.value = nextMembers;
      return;
    }
    members.value = nextMembers;
  });
}

function joinRaidRoom() {
  const s = socketRef.value;
  const raidId = props.raid?.id ?? null;
  if (!s?.connected || !props.open) return;
  if (raidId == null) return;
  const gid = props.guildId;
  if (gid <= 0) return;
  s.emit('raid:join', { guildId: gid, raidId });
  lastJoined.value = { guildId: gid, raidId };
}

function leaveRaidRoom() {
  const s = socketRef.value;
  const joined = lastJoined.value;
  if (!s || !joined) return;
  s.emit('raid:leave', { guildId: joined.guildId, raidId: joined.raidId });
  lastJoined.value = null;
}

onMounted(() => {
  connectSocketIfNeeded();
});

onUnmounted(() => {
  leaveRaidRoom();
  socketRef.value?.disconnect();
  socketRef.value = null;
});

watch(
  () => [props.open, props.guildId, props.raid?.id, socketRef.value?.connected] as const,
  () => {
    leaveRaidRoom();
    joinRaidRoom();
  }
);

/** Персонажи гильдии, которые не в рейде. */
const rosterNotInRaid = computed(() =>
  props.roster.filter((r) => !members.value.some((m) => m.character_id === r.character_id))
);

/** Состав гильдии (не в рейде), отфильтрованный по поиску, по алфавиту. */
const rosterFiltered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const list = q
    ? rosterNotInRaid.value.filter((r) => r.name.toLowerCase().includes(q))
    : rosterNotInRaid.value;
  return [...list].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
});

/** По slot_index получить участника. */
const memberBySlotIndex = computed(() => {
  const map = new Map<number, MemberSlot>();
  for (const m of members.value) {
    if (m.slot_index !== null) map.set(m.slot_index, m);
  }
  return map;
});

function getMemberByCharacterId(characterId: number): MemberSlot | undefined {
  return members.value.find((m) => m.character_id === characterId);
}

function onDragStart(e: DragEvent, characterId: number) {
  if (props.readonly) return;
  draggedCharacterId.value = characterId;
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', String(characterId));
  e.dataTransfer!.setData('application/json', JSON.stringify({ character_id: characterId }));
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
}

function onDragEnd() {
  if (props.readonly) return;
  draggedCharacterId.value = null;
  dragOverSlotIndex.value = null;
  dragOverRoster.value = false;
  if (pendingRemoteMembers.value) {
    members.value = pendingRemoteMembers.value;
    pendingRemoteMembers.value = null;
  }
}

function onDragOverSlot(e: DragEvent, slotIndex: number) {
  if (props.readonly) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
  dragOverSlotIndex.value = slotIndex;
}

function onDragLeaveSlot() {
  if (props.readonly) return;
  dragOverSlotIndex.value = null;
}

function onDragOverRoster(e: DragEvent) {
  if (props.readonly) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
  dragOverRoster.value = true;
}

function onDragLeaveRoster(e: DragEvent) {
  if (props.readonly) return;
  const el = rosterDropZoneRef.value;
  const related = e.relatedTarget as Node | null;
  if (el && related && el.contains(related)) return;
  dragOverRoster.value = false;
}

function onDropRoster(e: DragEvent) {
  if (props.readonly) return;
  e.preventDefault();
  dragOverRoster.value = false;
  const characterId =
    draggedCharacterId.value ??
    (e.dataTransfer?.getData('text/plain') ? Number(e.dataTransfer.getData('text/plain')) : null);
  if (characterId == null || !Number.isInteger(characterId)) return;
  if (getMemberByCharacterId(characterId)) removeFromRaid(characterId);
}

function buildPayload(): RaidCompositionMemberPayload[] {
  return members.value.map((m) => ({
    character_id: m.character_id,
    slot_index: m.slot_index,
  }));
}

function saveNow() {
  if (props.readonly) return;
  emit('save', buildPayload());
}

function onDropSlot(e: DragEvent, slotIndex: number) {
  if (props.readonly) return;
  e.preventDefault();
  dragOverSlotIndex.value = null;
  const characterId =
    draggedCharacterId.value ??
    (e.dataTransfer?.getData('text/plain') ? Number(e.dataTransfer.getData('text/plain')) : null);
  if (characterId == null || !Number.isInteger(characterId)) return;
  placeInSlot(characterId, slotIndex);
}

function placeInSlot(characterId: number, slotIndex: number) {
  if (props.readonly) return;
  selectedForSlot.value = null;
  let member = getMemberByCharacterId(characterId);
  if (!member) {
    const rosterMember = props.roster.find((r) => r.character_id === characterId);
    if (rosterMember) {
      member = { character_id: rosterMember.character_id, name: rosterMember.name, slot_index: null };
      members.value.push(member);
    } else return;
  }
  const previousSlot = member.slot_index;
  const previousInSlot = members.value.find((m) => m.slot_index === slotIndex);
  member.slot_index = slotIndex;
  if (previousInSlot && previousInSlot.character_id !== characterId) {
    previousInSlot.slot_index = previousSlot;
  }
  saveNow();
}

function removeFromRaid(characterId: number) {
  if (props.readonly) return;
  const idx = members.value.findIndex((m) => m.character_id === characterId);
  if (idx !== -1) {
    members.value.splice(idx, 1);
    saveNow();
  }
}

function selectRosterMember(id: number) {
  if (!isMobile.value) return;
  selectedForSlot.value = id;
  rosterPanelOpen.value = false;
}

function close() {
  emit('close');
}
</script>

<template>
  <ResponsiveModal
    :open="open"
    size="workspace"
    flush
    class="flex h-[90dvh] flex-col"
    :aria-describedby="undefined"
    @update:open="close"
  >
    <header class="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3">
      <div class="min-w-0">
        <DialogTitle as="h1" class="text-lg font-semibold truncate">
          {{ raid?.name ?? 'Рейд' }}
        </DialogTitle>
        <p class="text-xs text-muted-foreground">
          В рейде: {{ members.length }} участников
          <span v-if="readonly" class="ml-2">· Только просмотр</span>
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <Button
          v-if="!readonly"
          type="button"
          variant="outline"
          size="sm"
          class="md:hidden"
          @click="rosterPanelOpen = true"
        >
          Состав гильдии
        </Button>
        <Button variant="ghost" size="sm" class="h-9 w-9 shrink-0 p-0" aria-label="Закрыть" @click="close">
          ×
        </Button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 overflow-hidden">
      <component
        :is="isMobile ? ResponsiveModal : 'aside'"
        v-if="!readonly"
        v-bind="isMobile ? { open: rosterPanelOpen, title: 'Состав гильдии', flush: true, 'aria-describedby': undefined } : {}"
        class="flex min-h-0 flex-col bg-background"
        :class="isMobile ? 'h-[65dvh]' : 'w-64 shrink-0 border-r'"
        @update:open="rosterPanelOpen = $event"
      >
        <div class="shrink-0 border-b p-2">
          <div class="flex items-center justify-between gap-2 pb-2 md:hidden">
            <p class="text-sm font-medium">Состав гильдии</p>
            <Button type="button" variant="ghost" size="sm" class="h-9 w-9 p-0" aria-label="Закрыть" @click="rosterPanelOpen = false">
              ×
            </Button>
          </div>

          <div class="relative">
            <span class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
              </svg>
            </span>
            <Input
              v-model="searchQuery"
              type="text"
              placeholder="Поиск"
              class="h-9 pl-8"
              autocomplete="off"
              :disabled="readonly"
            />
          </div>
        </div>
        <div
          ref="rosterDropZoneRef"
          class="flex flex-1 flex-col overflow-y-auto p-2 transition-colors"
          :class="{ 'ring-2 ring-primary/40 rounded-md bg-primary/5': dragOverRoster }"
          @dragover="onDragOverRoster"
          @dragleave="onDragLeaveRoster"
          @drop="onDropRoster"
        >
          <p class="mb-2 text-xs font-medium text-muted-foreground hidden md:block">
            Состав гильдии
            <span v-if="!readonly && dragOverRoster" class="text-primary"> — отпустите, чтобы убрать из рейда</span>
          </p>
          <div class="space-y-1.5">
            <component
              :is="isMobile ? 'button' : 'div'"
              v-for="r in rosterFiltered"
              :key="r.character_id"
              :draggable="!isMobile"
              :type="isMobile ? 'button' : undefined"
              class="w-full text-left min-w-0 rounded-lg border bg-card px-2.5 py-2 text-sm hover:bg-muted/50"
              :class="readonly ? 'cursor-default opacity-70' : 'cursor-grab active:cursor-grabbing'"
              @click="selectRosterMember(r.character_id)"
              @dragstart="onDragStart($event, r.character_id)"
              @dragend="onDragEnd"
            >
              <span class="block min-w-0 truncate" :title="r.name">{{ r.name }}</span>
              <span v-if="r.is_shadow" class="text-xs text-muted-foreground">Без аккаунта</span>
            </component>
          </div>
        </div>
      </component>

      <!-- Правая часть: сетка -->
      <div class="flex-1 overflow-auto p-4">
        <p class="mb-3 text-sm text-muted-foreground">
          <template v-if="!readonly">
            <span v-if="selectedForSlot !== null">Нажмите на ячейку для выбранного персонажа.</span>
            <span v-else-if="isMobile">Выберите персонажа в составе гильдии, затем нажмите на ячейку.</span>
            <span v-else>Перетащите участников в ячейки. Сетка {{ GRID_COLUMNS }} x {{ GRID_ROWS }}.</span>
          </template>
          <template v-else>
            Просмотр состава рейда. Сетка {{ GRID_COLUMNS }} x {{ GRID_ROWS }}.
          </template>
        </p>
        <div class="flex flex-nowrap gap-x-1">
          <div
            v-for="party in partyColumns"
            :key="party.partyIndex"
            class="flex flex-col rounded-md bg-muted/30 p-1.5 gap-5"
          >
            <div
              v-for="(block, blockIdx) in party.blocks"
              :key="blockIdx"
              class="mb-2 flex flex-col gap-1.5 last:mb-0"
            >
              <p class="text-center text-xs font-medium text-muted-foreground">
                Пати {{ blockIdx * partyColumns.length + party.partyIndex + 1 }}
              </p>
              <div
                v-for="slotIndex in block"
                :key="slotIndex"
                :data-slot-index="slotIndex"
                class="relative flex h-8 w-24 min-w-[96px] items-center justify-center rounded border border-border bg-background/80 py-2 text-center text-sm transition-colors"
                :class="{
                  'border-primary bg-primary/10 ring-1 ring-primary/30': dragOverSlotIndex === slotIndex,
                }"
                @dragover="onDragOverSlot($event, slotIndex)"
                @dragleave="onDragLeaveSlot"
                @drop="onDropSlot($event, slotIndex)"
              >
              <button
                v-if="selectedForSlot !== null"
                type="button"
                class="absolute inset-0 z-10 rounded border border-primary/50 bg-primary/10"
                :aria-label="'Поместить в ячейку ' + (slotIndex + 1)"
                @click="placeInSlot(selectedForSlot, slotIndex)"
              />
              <template v-if="memberBySlotIndex.get(slotIndex)">
                <div class="flex w-full items-center justify-center gap-0.5">
                  <span
                    :draggable="!readonly"
                    class="min-w-0 flex-1 truncate px-1 font-medium hover:opacity-90"
                    :class="readonly ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'"
                    :title="memberBySlotIndex.get(slotIndex)!.name"
                    @dragstart="onDragStart($event, memberBySlotIndex.get(slotIndex)!.character_id)"
                    @dragend="onDragEnd"
                  >
                    {{ memberBySlotIndex.get(slotIndex)!.name }}
                  </span>
                  <Button
                    v-if="!readonly"
                    type="button"
                    variant="ghost"
                    size="sm"
                    class="h-5 w-5 shrink-0 p-0 text-muted-foreground hover:text-destructive"
                    aria-label="Убрать из рейда"
                    @click.stop="removeFromRaid(memberBySlotIndex.get(slotIndex)!.character_id)"
                  >
                    ×
                  </Button>
                </div>
              </template>
              <span v-else class="text-muted-foreground/50">—</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </ResponsiveModal>
</template>
