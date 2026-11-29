<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ChevronRight, Shield } from '@lucide/vue';
import { CharacterClassBadge } from '@/entities/character';
import type { GuildRosterMember } from '@/shared/api/guildsApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Badge } from '@/shared/ui';
import RosterMemberTags from './RosterMemberTags.vue';

const props = defineProps<{ guildId: number; member: GuildRosterMember }>();
const initials = computed(() => {
  const [first, second] = props.member.name.trim().split(/\s+/);
  if (!first) return '?';
  return (second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)).toUpperCase();
});
</script>

<template>
  <li>
    <RouterLink
      :to="{ name: 'guild-roster-member', params: { id: guildId, characterId: member.character_id } }"
      :aria-labelledby="'roster-member-' + member.character_id"
      class="member-row group hover:bg-muted/35 focus-visible:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <Avatar
        :src="storageImageUrl(member.avatar_url)"
        :fallback="initials"
        aria-hidden="true"
        class="member-avatar size-11 rounded-xl border sm:size-13"
        fallback-class="rounded-none bg-muted font-semibold text-muted-foreground"
      />
      <div class="member-identity grid min-w-0 gap-1.5">
        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 :id="'roster-member-' + member.character_id" class="text-base font-semibold tracking-tight wrap-anywhere sm:text-lg">
            {{ member.name }}
          </h3>
          <Badge v-if="member.is_shadow" variant="outline" class="text-xs font-normal text-muted-foreground">
            Без аккаунта
          </Badge>
        </div>
        <div v-if="member.game_classes?.length" class="flex min-w-0 flex-wrap gap-x-3 gap-y-1 wrap-anywhere">
          <CharacterClassBadge
            v-for="gameClass in member.game_classes"
            :key="gameClass.id"
            :game-class="gameClass"
          />
        </div>
      </div>
      <span
        v-if="member.guild_role"
        class="member-role inline-flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground"
      >
        <Shield class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span class="sr-only">Роль в гильдии — </span>
        <span class="wrap-anywhere">{{ member.guild_role.name }}</span>
      </span>
      <RosterMemberTags :member="member" class="member-tags" />
      <ChevronRight class="member-arrow size-4 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
    </RouterLink>
  </li>
</template>

<style scoped>
.member-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 0.75rem;
  row-gap: 0.4rem;
  padding: 1rem clamp(0.875rem, 2vw, 1.5rem);
}

.member-avatar {
  grid-area: 1 / 1;
}

.member-identity {
  grid-area: 1 / 2;
}

.member-role,
.member-tags {
  grid-column: 2;
}

.member-arrow {
  grid-area: 1 / -2;
}

@media (min-width: 48rem) {
  .member-row {
    grid-template-columns: auto minmax(0, 1fr) fit-content(28%) auto;
    column-gap: 1rem;
  }

  .member-role {
    grid-area: 1 / 3;
  }

  .member-tags {
    grid-column: 2 / 4;
  }
}
</style>
