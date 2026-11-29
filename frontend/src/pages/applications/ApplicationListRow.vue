<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { CalendarDays, ChevronRight, UserRound } from '@lucide/vue';
import type { GuildApplicationItem } from '@/shared/api/guildsApi';
import { formatDateTimeFull } from '@/shared/lib/relativeTime';
import ApplicationStatusBadge from './ApplicationStatusBadge.vue';
import { applicationKind } from './applicationKind';

const props = defineProps<{
  application: GuildApplicationItem;
  timezone?: string;
  guildView?: boolean;
}>();

const kind = computed(() => applicationKind(props.application));
const date = computed(() => formatDateTimeFull(props.application.created_at, props.timezone));
const characterName = computed(() => props.application.character?.name || `Персонаж #${props.application.character_id}`);
const title = computed(() => props.guildView
  ? characterName.value
  : props.application.guild?.name || `Гильдия #${props.application.guild_id}`);
</script>

<template>
  <li>
    <RouterLink
      :to="{
        name: guildView ? 'guild-application-show' : 'guild-application-my',
        params: { id: application.guild_id, applicationId: application.id },
      }"
      class="entry group grid items-start gap-x-3 gap-y-2 px-4 py-4 text-foreground transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:items-center sm:gap-x-4 sm:px-6"
    >
      <span
        class="entry-icon grid size-10 place-items-center rounded-xl border sm:size-11"
        :class="application.kind === 'invitation'
          ? 'border-sky-500/20 bg-sky-500/10 text-sky-800 dark:text-sky-300'
          : 'border-border bg-muted/50 text-muted-foreground'"
      >
        <component :is="kind.icon" class="size-5" aria-hidden="true" />
      </span>
      <div class="entry-body grid min-w-0 gap-1">
        <span class="text-xs font-medium text-muted-foreground">
          {{ kind.label }}
        </span>
        <h2 class="text-base leading-snug font-semibold tracking-tight wrap-anywhere group-hover:underline">
          {{ title }}
        </h2>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-relaxed text-muted-foreground">
          <span v-if="!guildView" class="inline-flex min-w-0 items-baseline gap-1.5 wrap-anywhere">
            <UserRound class="size-3.5 shrink-0 self-center" aria-hidden="true" />
            <span>
              <span v-if="application.character?.name" class="sr-only">Персонаж </span>
              {{ characterName }}
              <template v-if="application.character?.game?.name">
                · {{ application.character.game.name }}
              </template>
            </span>
          </span>
          <span v-else-if="application.invited_by_character?.name" class="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
            <UserRound class="size-3.5 shrink-0" aria-hidden="true" />
            От кого · {{ application.invited_by_character.name }}
          </span>
          <time v-if="date" :datetime="application.created_at ?? undefined" class="inline-flex items-center gap-1.5">
            <CalendarDays class="size-3.5" aria-hidden="true" />
            {{ date }}
          </time>
        </div>
      </div>
      <ApplicationStatusBadge :application="application" :guild-view="guildView" class="entry-status" />
      <ChevronRight class="entry-arrow size-4 self-center text-muted-foreground" aria-hidden="true" />
    </RouterLink>
  </li>
</template>

<style scoped>
.entry {
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'icon body arrow'
    '. status .';
}

.entry-icon {
  grid-area: icon;
}

.entry-body {
  grid-area: body;
}

.entry-status {
  grid-area: status;
}

.entry-arrow {
  grid-area: arrow;
}

@media (min-width: 40rem) {
  .entry {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-areas: 'icon body status arrow';
  }
}
</style>
