<script setup lang="ts">
import { computed, ref } from 'vue';
import { X } from '@lucide/vue';
import type { GuildRosterMember, RaidMemberItem } from '@/shared/api/guildsApi';
import { Button } from '@/shared/ui';
import RaidMemberLabel from './RaidMemberLabel.vue';

const props = defineProps<{
  number: number;
  slots: number[];
  occupants: Map<number, RaidMemberItem>;
  classesByCharacter: ReadonlyMap<number, GuildRosterMember['game_classes']>;
  target: number | null;
  tabSlot: number | null;
  readonly: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  choose: [slot: number];
  focus: [slot: number];
  remove: [id: number];
  drag: [event: DragEvent, id: number];
  drop: [slot: number];
  end: [];
}>();
const over = ref<number | null>(null);
const places = computed(() => props.slots.map(slot => {
  const member = props.occupants.get(slot);
  return {
    slot,
    member,
    classes: member && props.classesByCharacter.get(member.character_id),
  };
}));

function allowDrop(event: DragEvent, slot: number) {
  if (props.readonly || props.busy) return;
  event.preventDefault();
  over.value = slot;
}

function drop(slot: number) {
  over.value = null;
  emit('drop', slot);
}
</script>

<template>
  <section :aria-label="'Группа ' + number" class="party">
    <header class="mb-1.5 flex items-baseline justify-between gap-1 px-1">
      <h3 class="text-xs font-semibold whitespace-nowrap">Группа {{ number }}</h3>
      <span class="text-[0.65rem] text-muted-foreground tabular-nums">
        {{ slots.filter(slot => occupants.has(slot)).length }}/{{ slots.length }}
      </span>
    </header>
    <ol class="grid gap-1">
      <li
        v-for="({ slot, member, classes }, i) in places"
        :key="slot"
        :data-slot-index="slot"
        class="party-slot"
        :class="{
          'is-filled': member,
          'is-target': target === slot || over === slot,
        }"
        @dragover="allowDrop($event, slot)"
        @dragleave="over = null"
        @drop.prevent="drop(slot)"
      >
        <component
          :is="readonly ? 'span' : 'button'"
          :type="readonly ? undefined : 'button'"
          :tabindex="readonly ? undefined : slot === tabSlot ? 0 : -1"
          :disabled="readonly ? undefined : busy"
          :draggable="!readonly && !busy && !!member"
          :aria-label="'Группа ' + number + ', место ' + (i + 1) + ' — ' + (member?.name ?? 'свободно')"
          :aria-describedby="classes?.length ? 'raid-slot-classes-' + slot : undefined"
          :title="member ? undefined : 'Свободное место ' + (i + 1)"
          class="slot-person"
          @focus="emit('focus', slot)"
          @click="!readonly && emit('choose', slot)"
          @dragstart="member && emit('drag', $event, member.character_id)"
          @dragend="emit('end')"
        >
          <RaidMemberLabel
            v-if="member"
            :name="member.name"
            :classes="classes"
            :description-id="'raid-slot-classes-' + slot"
            :focusable-icons="readonly"
            class="justify-center"
            truncate-name
          />
          <template v-else>—</template>
        </component>
        <Button
          v-if="!readonly && member"
          size="icon"
          variant="ghost"
          class="size-6 shrink-0 hover:text-destructive"
          :aria-label="'Убрать из рейда — ' + member.name"
          title="Убрать из рейда"
          :tabindex="slot === tabSlot ? 0 : -1"
          :disabled="busy"
          @click="emit('remove', member.character_id)"
        >
          <X class="size-3!" aria-hidden="true" />
        </Button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.party {
  min-width: 0;
  padding: 0.4rem;
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--muted) 32%, var(--background));
}

.party-slot {
  display: flex;
  align-items: center;
  min-width: 0;
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
  border-radius: 0.35rem;
  background: var(--background);
  color: color-mix(in srgb, var(--muted-foreground) 55%, var(--background));
}

.party-slot.is-filled {
  border-color: color-mix(in srgb, var(--foreground) 25%, var(--border));
  background: color-mix(in srgb, var(--foreground) 6%, var(--card));
  color: var(--foreground);
  font-weight: 600;
}

.party-slot.is-target,
.party-slot:focus-within {
  outline: 2px solid var(--ring);
  outline-offset: -1px;
}

.slot-person {
  flex: 1;
  min-width: 0;
  padding: 0.38rem 0.3rem;
  overflow: hidden;
  font-size: 0.8rem;
  line-height: 1.125rem;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

button.slot-person:hover {
  background: var(--accent);
}

.slot-person[draggable="true"] {
  cursor: grab;
}

@media (pointer: coarse) {
  .slot-person {
    padding-block: 0.65rem;
  }
}
</style>
