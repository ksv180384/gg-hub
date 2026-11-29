<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowUpRight } from '@lucide/vue';
import { CharacterClassBadge } from '@/entities/character';
import type { GuildApplicationItem } from '@/shared/api/guildsApi';
import { formatDateTimeFull } from '@/shared/lib/relativeTime';
import { Card } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import { applicationKind } from './applicationKind';
import ApplicationStatusBadge from './ApplicationStatusBadge.vue';

const props = defineProps<{
  application: GuildApplicationItem;
  guildView?: boolean;
}>();
const auth = useAuthStore();
const characterName = computed(() => props.application.character?.name || `Персонаж #${props.application.character_id}`);
const guildName = computed(() => props.application.guild?.name || `Гильдия #${props.application.guild_id}`);
const dates = computed(() => [
  { label: 'Дата создания', iso: props.application.created_at },
  { label: 'Дата решения', iso: props.application.reviewed_at },
].map(item => ({
  ...item,
  text: formatDateTimeFull(item.iso, auth.user?.timezone ?? undefined),
})).filter(item => item.text));
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <header class="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7 sm:py-6">
      <div class="flex min-w-0 items-center gap-3 sm:gap-4">
        <span
          class="grid size-11 shrink-0 place-items-center rounded-xl border sm:size-14"
          :class="application.kind === 'invitation'
            ? 'border-sky-500/20 bg-sky-500/10 text-sky-800 dark:text-sky-300'
            : 'bg-muted/50 text-muted-foreground'"
        >
          <component :is="applicationKind(application).icon" class="size-5 sm:size-6" aria-hidden="true" />
        </span>
        <div class="grid min-w-0 gap-1">
          <p class="text-sm text-muted-foreground">{{ applicationKind(application).label }}</p>
          <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
            <span v-if="guildView">{{ characterName }}</span>
            <RouterLink
              v-else
              :to="{ name: 'guild-info', params: { id: application.guild_id } }"
              class="group rounded hover:underline"
              title="О гильдии"
            >
              {{ guildName }}
              <ArrowUpRight class="inline size-4 align-middle text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
            </RouterLink>
          </h1>
        </div>
      </div>
      <div role="status">
        <ApplicationStatusBadge :application="application" :guild-view="guildView" />
      </div>
    </header>
    <HistoryRetentionNote kind="applications" class="px-5 pb-4 sm:px-7" />

    <dl class="facts grid gap-x-4 gap-y-4 border-t bg-muted/25 px-5 py-5 text-sm sm:gap-x-6 sm:px-7">
      <div class="grid min-w-0 content-start gap-1">
        <dt>{{ guildView ? 'Гильдия' : 'Ваш персонаж' }}</dt>
        <dd class="font-semibold wrap-anywhere">
          <RouterLink v-if="guildView" :to="{ name: 'guild-info', params: { id: application.guild_id } }" class="reading-link">
            {{ guildName }}
          </RouterLink>
          <template v-else>{{ characterName }}</template>
        </dd>
        <dd v-if="!guildView && application.character?.game_classes?.length" class="mt-1 flex flex-wrap gap-2">
          <CharacterClassBadge
            v-for="gameClass in application.character.game_classes"
            :key="gameClass.id"
            :game-class="gameClass"
          />
        </dd>
      </div>
      <div v-if="guildView && application.character?.game_classes?.length">
        <dt>Классы персонажа</dt>
        <dd class="flex flex-wrap gap-2">
          <CharacterClassBadge v-for="gameClass in application.character.game_classes" :key="gameClass.id" :game-class="gameClass" />
        </dd>
      </div>
      <div v-if="application.character?.game?.name">
        <dt>Игра</dt>
        <dd>{{ application.character.game.name }}</dd>
      </div>
      <div v-if="application.invited_by_character?.name">
        <dt>Приглашение от</dt>
        <dd>{{ application.invited_by_character.name }}</dd>
      </div>
      <div v-if="application.status === 'revoked' && application.revoked_by_character?.name">
        <dt>Отозвал приглашение</dt>
        <dd>{{ application.revoked_by_character.name }}</dd>
      </div>
      <div v-for="date in dates" :key="date.label">
        <dt>{{ date.label }}</dt>
        <dd>
          <time :datetime="date.iso ?? undefined">{{ date.text }}</time>
        </dd>
      </div>
    </dl>
    <slot />
  </Card>
</template>

<style scoped>
.facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
}

@media (max-width: 39.99rem) {
  .facts {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.75rem), 1fr));
  }
}

.facts dt {
  margin-bottom: 0.25rem;
  font-size: 0.75rem;
  color: var(--muted-foreground);
}

.facts dd {
  overflow-wrap: anywhere;
}
</style>
