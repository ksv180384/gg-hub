<script setup lang="ts">
import { ArrowUpRight, Crown, Globe, Server, Shield } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import { CharacterClassBadge } from '@/entities/character';
import CharacterTags from '@/entities/character/ui/CharacterTags.vue';
import type { Character } from '@/shared/api/charactersApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar } from '@/shared/ui';

defineProps<{ character: Character }>();
</script>

<template>
  <article
    :aria-labelledby="`character-name-${character.id}`"
    class="group relative flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground transition-colors hover:border-foreground/30"
  >
    <div class="flex min-w-0 items-start gap-3.5">
      <Avatar
        :src="storageImageUrl(character.avatar_url)"
        alt=""
        :fallback="character.name.slice(0, 2).toUpperCase()"
        aria-hidden="true"
        class="size-14 rounded-xl border sm:size-16"
        fallback-class="rounded-none bg-muted text-lg font-semibold tracking-tight text-muted-foreground"
      />
      <div class="my-auto min-w-0 flex-1 space-y-1.5">
        <h2 :id="`character-name-${character.id}`" class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">
          <RouterLink
            :to="{ name: 'game-character-show', params: { id: character.id } }"
            class="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {{ character.name }}
          </RouterLink>
        </h2>
        <div v-if="character.game_classes?.length" class="flex flex-wrap gap-x-3 gap-y-1.5 wrap-anywhere">
          <CharacterClassBadge
            v-for="gameClass in character.game_classes"
            :key="gameClass.id"
            :game-class="gameClass"
          />
        </div>
      </div>
      <ArrowUpRight class="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
    </div>

    <div
      v-if="character.guild || character.is_main"
      class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      <RouterLink
        v-if="character.guild"
        :to="{ name: 'guild-info', params: { id: character.guild.id } }"
        class="reading-link relative z-10 inline-flex min-w-0 items-center gap-1.5 rounded font-medium wrap-anywhere"
      >
        <Shield class="size-4 shrink-0" aria-hidden="true" />
        <span class="sr-only">Гильдия </span>{{ character.guild.name }}
      </RouterLink>
      <span v-if="character.is_main" class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Crown class="size-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
        Основной
      </span>
    </div>
    <CharacterTags v-if="character.tags?.length" :tags="character.tags" />

    <div v-if="character.localization?.name || character.server?.name || $slots.actions" class="mt-auto grid gap-4">
      <dl
        v-if="character.localization?.name || character.server?.name"
        class="flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm"
      >
        <div v-if="character.localization?.name" class="flex min-w-0 items-center gap-2">
          <dt class="text-muted-foreground">
            <Globe class="size-4" aria-hidden="true" />
            <span class="sr-only">Локализация</span>
          </dt>
          <dd class="wrap-anywhere">{{ character.localization.name }}</dd>
        </div>
        <div v-if="character.server?.name" class="flex min-w-0 items-center gap-2">
          <dt class="text-muted-foreground">
            <Server class="size-4" aria-hidden="true" />
            <span class="sr-only">Сервер</span>
          </dt>
          <dd class="wrap-anywhere">{{ character.server.name }}</dd>
        </div>
      </dl>
      <footer
        v-if="$slots.actions"
        class="relative z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t bg-muted/20 px-5 py-2"
      >
        <slot name="actions" />
      </footer>
    </div>
  </article>
</template>
