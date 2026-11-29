<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowUpRight, Crown, MapPin, Package, UsersRound } from '@lucide/vue';
import type { ConstantParty } from '@/shared/api/constantPartiesApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Badge, Card } from '@/shared/ui';

const props = defineProps<{ party: ConstantParty }>();
const plural = new Intl.PluralRules('ru');
const memberCount = computed(() => {
  const count = props.party.members_count ?? props.party.members?.length;
  if (count == null) return '';
  const form = plural.select(count);
  return count + ' ' + (form === 'one' ? 'участник' : form === 'few' ? 'участника' : 'участников');
});
const location = computed(() => [props.party.localization?.name, props.party.server?.name].filter(Boolean).join(' · '));
const myCharacter = computed(() => props.party.members?.find(
  member => member.character_id === props.party.my_member?.character_id,
)?.character);
const isLeader = computed(() => props.party.my_member?.role === 'leader');
</script>

<template>
  <Card class="group min-w-0 rounded-2xl shadow-none transition-colors hover:border-foreground/40">
    <RouterLink
      :to="{ name: 'constant-party-show', params: { id: party.id } }"
      :aria-label="party.name"
      class="flex h-full min-w-0 flex-col rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div class="grid flex-1 content-start gap-3 p-4 sm:p-5">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">{{ party.name }}</h3>
          <ArrowUpRight class="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
        </div>
        <div v-if="location || memberCount" class="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span v-if="location" class="flex min-w-0 items-center gap-1.5">
            <MapPin class="size-4 shrink-0" aria-hidden="true" />
            <span class="wrap-anywhere">{{ location }}</span>
          </span>
          <span v-if="memberCount" class="flex items-center gap-1.5">
            <UsersRound class="size-4" aria-hidden="true" />
            {{ memberCount }}
          </span>
        </div>
      </div>

      <div
        v-if="party.leader?.name || party.my_member"
        class="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t bg-muted/20 px-4 py-3 sm:px-5"
      >
        <div v-if="party.leader?.name" class="flex min-w-0 items-center gap-2">
          <Avatar
            :src="storageImageUrl(party.leader.avatar_url)"
            :fallback="party.leader.name.slice(0, 2).toUpperCase()"
            class="size-9 rounded-lg"
            fallback-class="rounded-lg text-xs"
            aria-hidden="true"
          />
          <div class="min-w-0">
            <p class="text-xs text-muted-foreground">Лидер группы</p>
            <p class="text-sm font-semibold wrap-anywhere">{{ party.leader.name }}</p>
          </div>
        </div>
        <div v-if="party.my_member" class="ml-auto grid min-w-0 justify-items-end gap-1 text-right">
          <span v-if="myCharacter && !isLeader" class="text-xs text-muted-foreground wrap-anywhere">
            Ваш персонаж · {{ myCharacter.name }}
          </span>
          <Badge variant="outline" class="gap-1.5 rounded-full bg-card px-2 py-1 font-medium">
            <Crown v-if="isLeader" class="size-3.5" aria-hidden="true" />
            <Package v-else-if="party.my_member.can_manage_storage" class="size-3.5" aria-hidden="true" />
            {{ isLeader ? 'Вы лидер' : party.my_member.can_manage_storage ? 'Управление хранилищем' : 'Участник' }}
          </Badge>
        </div>
      </div>
    </RouterLink>
  </Card>
</template>
