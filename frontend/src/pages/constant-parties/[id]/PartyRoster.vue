<script setup lang="ts">
import { ChevronRight, KeyRound, MailPlus, UserRoundPlus, UsersRound } from '@lucide/vue';
import { Avatar, Button, Card } from '@/shared/ui';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import type { RosterCharacter } from './rosterCharacter';

defineProps<{
  characters: RosterCharacter[];
  selectedKey?: string;
  canInvite: boolean;
  canCreateShadow: boolean;
}>();
const filter = defineModel<'all' | 'active' | 'inactive'>('filter', { required: true });
const emit = defineEmits<{
  invite: [];
  createShadow: [];
  select: [character: RosterCharacter];
}>();
const filters = [
  { value: 'active', label: 'Активные' },
  { value: 'inactive', label: 'Неактивные' },
  { value: 'all', label: 'Все' },
] as const;
</script>

<template>
  <Card role="region" aria-labelledby="party-roster" class="min-w-0 self-start overflow-hidden rounded-2xl shadow-none">
    <header class="grid gap-3 border-b bg-muted/25 p-3.5">
      <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 id="party-roster" class="flex items-center gap-2 text-base font-semibold">
          <UsersRound class="size-4 text-muted-foreground" aria-hidden="true" />
          Персонажи
          <span aria-hidden="true" class="text-xs font-medium text-muted-foreground tabular-nums">
            {{ characters.length }}
          </span>
        </h2>
        <Button
          v-if="canInvite"
          variant="outlinePrimary"
          class="min-h-10 rounded-lg px-3"
          @click="emit('invite')"
        >
          <MailPlus aria-hidden="true" />
          Пригласить
        </Button>
      </div>
      <Button
        v-if="canCreateShadow"
        class="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal rounded-xl border-teal-700 bg-teal-700 px-3 py-2 text-left leading-snug text-white hover:bg-teal-800 focus-visible:ring-teal-500 dark:border-teal-500/30 dark:bg-teal-800 dark:hover:bg-teal-700"
        @click="emit('createShadow')"
      >
        <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-white/15">
          <UserRoundPlus aria-hidden="true" />
        </span>
        <span>Добавить персонажа без&nbsp;аккаунта</span>
      </Button>
    </header>
    <div role="group" aria-label="Состояние участников" class="mx-3 my-3 grid grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1">
      <Button
        v-for="option in filters"
        :key="option.value"
        variant="ghost"
        size="sm"
        class="px-1"
        :class="{ 'bg-card text-foreground shadow-sm': filter === option.value }"
        :aria-pressed="filter === option.value"
        @click="filter = option.value"
      >
        {{ option.label }}
      </Button>
    </div>
    <ul v-if="characters.length" class="max-h-72 space-y-1 overflow-y-auto px-2 pb-2 lg:max-h-[60vh]">
      <li v-for="character in characters" :key="character.key">
        <Button
          variant="ghost"
          class="h-auto min-h-12 w-full justify-start gap-3 rounded-lg px-2 py-2 text-left whitespace-normal"
          :class="{ 'bg-teal-600/10 text-foreground ring-1 ring-inset ring-teal-600/20': selectedKey === character.key }"
          :aria-label="character.name"
          :aria-pressed="selectedKey === character.key"
          @click="emit('select', character)"
        >
          <Avatar
            :src="storageImageUrl(character.avatarUrl)"
            :fallback="character.name.slice(0, 2).toUpperCase()"
            class="size-9 rounded-lg"
            fallback-class="rounded-lg text-xs"
            aria-hidden="true"
          />
          <span class="grid min-w-0 flex-1 gap-0.5">
            <span class="text-sm font-semibold wrap-anywhere">{{ character.name }}</span>
            <span class="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
              {{ character.isActive ? (character.role === 'leader' ? 'Лидер' : 'Участник') : 'Неактивен' }}
              <span v-if="character.isShadow">· Без аккаунта</span>
              <KeyRound v-if="character.canManageStorage" class="size-3" aria-label="Управление хранилищем" />
            </span>
          </span>
          <ChevronRight v-if="selectedKey === character.key" aria-hidden="true" />
        </Button>
      </li>
    </ul>
    <p v-else class="px-4 pb-5 text-sm text-muted-foreground">Персонажей в этой категории нет.</p>
  </Card>
</template>
