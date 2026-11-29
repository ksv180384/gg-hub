<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Users } from '@lucide/vue';
import type { RaidDescendantUser } from '@/shared/api/guildsApi';
import { Button, Input } from '@/shared/ui';
import CharacterClassIcons from '@/entities/character/ui/CharacterClassIcons.vue';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import RosterMemberTags from '../roster/RosterMemberTags.vue';

const props = defineProps<{
  open: boolean;
  raidName: string;
  users: RaidDescendantUser[];
  loading: boolean;
  error: string;
}>();
const emit = defineEmits<{ close: []; retry: [] }>();
const query = ref('');
watch(() => props.open, () => { query.value = ''; });
const filteredUsers = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return props.users;
  return props.users.flatMap(user => {
    if (user.user_name?.toLowerCase().includes(term)) return [user];
    const characters = user.characters.filter(character =>
      [character.name, ...character.raids.map(raid => raid.name)].some(name => name.toLowerCase().includes(term)));
    return characters.length ? [{ ...user, characters }] : [];
  });
});
</script>

<template>
  <TitledModal :open="open" title="Участники рейда" :subtitle="raidName" size="large" @close="emit('close')">
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Загрузка участников…</p>
    <div v-else-if="error" class="grid justify-items-start gap-3">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" size="sm" @click="emit('retry')">Повторить</Button>
    </div>
    <p v-else-if="!users.length" class="text-sm text-muted-foreground">В дочерних рейдах пока нет участников.</p>
    <div v-else class="grid gap-3">
      <Input v-model="query" type="search" aria-label="Поиск участников" placeholder="Найти пользователя, персонажа или рейд" />
      <article v-for="user in filteredUsers" :key="user.user_id ?? 'shadow-' + user.characters[0]?.id" class="min-w-0 rounded-xl border">
        <h3 class="rounded-t-xl bg-muted/40 px-4 py-2 text-sm font-semibold wrap-anywhere">
          {{ user.user_id == null ? 'Без аккаунта' : user.user_name || 'Пользователь #' + user.user_id }}
        </h3>
        <div v-for="character in user.characters" :key="character.id" class="grid gap-2 border-t px-4 py-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-medium wrap-anywhere">{{ character.name }}</span>
            <CharacterClassIcons :classes="character.game_classes" focusable />
          </div>
          <RosterMemberTags :member="{ tags: character.tags, personal_tags: [] }" show-all />
          <div v-if="character.raids.length" class="flex items-start gap-1.5 text-xs text-muted-foreground">
            <Users class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="wrap-anywhere">{{ character.raids.map(raid => raid.name).join(' · ') }}</span>
          </div>
        </div>
      </article>
      <p v-if="!filteredUsers.length" role="status" class="py-3 text-sm text-muted-foreground">Участники не найдены.</p>
    </div>
  </TitledModal>
</template>
