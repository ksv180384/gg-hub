<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Avatar, Tooltip } from '@/shared/ui';
import type { Character } from '@/shared/api/charactersApi';
import { CharacterClassBadge } from '@/entities/character';
import CharacterTags from './CharacterTags.vue';

defineProps<{
  character: Character;
  clickable?: boolean;
}>();

defineEmits<{ (e: 'click'): void }>();
</script>

<template>
  <li
    class="relative w-full rounded-lg border border-border bg-background p-4 shadow-sm transition-colors hover:border-primary/30 hover:bg-muted/20"
    :class="clickable ? 'cursor-pointer' : ''"
    @click="$emit('click')"
  >
    <div class="flex min-w-0 items-start gap-4 pr-10">
      <Avatar
        :src="character.avatar_url ?? undefined"
        :alt="character.name"
        :fallback="character.name.slice(0, 2).toUpperCase()"
        class="h-20 w-20 shrink-0 rounded-lg border border-border bg-muted/40"
      />

      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p
            class="min-w-0 truncate text-base font-semibold leading-6 text-foreground"
            :title="character.name"
          >
            {{ character.name }}
          </p>
          <Tooltip v-if="character.is_main" content="Основной">
            <span class="inline-flex shrink-0 text-amber-500" aria-label="Основной">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M2 17l2-7 4 3 4-6 4 6 4-3 2 7H2zm0 2h20v2H2v-2z" />
              </svg>
            </span>
          </Tooltip>
        </div>

        <p class="mt-1 text-sm text-muted-foreground">
          <span v-if="character.localization?.name" :title="'Локализация'">{{ character.localization.name }}</span>
          <template v-if="character.localization?.name && character.server?.name"> · </template>
          <span v-if="character.server?.name" :title="'Сервер'">{{ character.server.name }}</span>
          <template v-if="!character.localization?.name && !character.server?.name">—</template>
        </p>

        <p v-if="character.guild" class="mt-1 text-sm text-muted-foreground">
          <span>Гильдия: </span>
          <RouterLink
            :to="{ name: 'guild-info', params: { id: character.guild.id } }"
            class="font-medium text-primary hover:underline"
            @click.stop
          >
            {{ character.guild.name }}
          </RouterLink>
        </p>
      </div>
    </div>

    <div
      v-if="character.game_classes?.length || character.tags?.length"
      class="mt-3 space-y-2"
    >
      <div v-if="character.game_classes?.length" class="flex w-full flex-wrap items-center gap-1.5">
        <CharacterClassBadge
          v-for="gc in character.game_classes"
          :key="gc.id"
          :game-class="gc"
        />
      </div>

      <CharacterTags v-if="character.tags?.length" :tags="character.tags" />
    </div>

    <div
      v-if="$slots.actions"
      class="absolute right-2 top-2 flex shrink-0 items-center"
      @click.stop
    >
      <slot name="actions" />
    </div>
  </li>
</template>

