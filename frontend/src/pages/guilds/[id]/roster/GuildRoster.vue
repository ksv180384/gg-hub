<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { RefreshCw, UsersRound } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import GuildRosterImport from '@/features/shadow-roster/GuildRosterImport.vue';
import ShadowMemberEditor from '@/features/shadow-roster/ShadowMemberEditor.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { gamesApi, type GameClassCatalogItem } from '@/shared/api/gamesApi';
import { guildsApi, type Guild, type GuildRosterResponse } from '@/shared/api/guildsApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import RosterDirectory from './RosterDirectory.vue';

const props = defineProps<{ guildId: number }>();
const route = useRoute();
const router = useRouter();
const guild = ref<Guild | null>(null);
const roster = ref<GuildRosterResponse | null>(null);
const gameClasses = ref<GameClassCatalogItem[]>([]);
const maxClasses = ref(1);
const error = ref('');
const status = ref<number>();
const canManage = computed(() => roster.value?.my_permission_slugs.includes('manage-shadow-members'));
let active = true;
let rosterRequest = 0;

async function loadRoster() {
  const request = ++rosterRequest;
  error.value = '';
  status.value = undefined;
  try {
    const response = await guildsApi.getGuildRoster(props.guildId);
    if (active && request === rosterRequest) roster.value = response;
  } catch (cause) {
    if (!active || request !== rosterRequest) return;
    roster.value = null;
    status.value = (cause as ApiError).status;
    error.value = 'Не удалось загрузить состав гильдии.';
  }
}

async function load() {
  error.value = '';
  try {
    const response = await guildsApi.getGuild(props.guildId);
    if (!active) return;
    guild.value = response;
    if (response.game_id) {
      void gamesApi.getGameClasses(response.game_id).then(classes => {
        if (active) gameClasses.value = classes;
      }).catch(() => { /* Use classes available in the roster. */ });
      void gamesApi.getGame(response.game_id).then(game => {
        if (active) maxClasses.value = Math.max(1, game.max_classes_per_character ?? 1);
      }).catch(() => { /* Keep the default class limit. */ });
    }
    await loadRoster();
  } catch (cause) {
    if (!active) return;
    if ((cause as ApiError).status === 404) {
      await router.replace({ name: 'guilds' });
      return;
    }
    error.value = 'Не удалось загрузить гильдию.';
  }
}

onMounted(load);
onUnmounted(() => {
  active = false;
});
</script>

<template>
  <NotFoundPage v-if="status === 403 || status === 404" />
  <JournalFeed v-else aria-labelledby="roster-heading">
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 id="roster-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">Состав гильдии</h1>
      <GuildIdentityLink v-if="guild" :guild="guild" />
    </header>

    <div class="grid min-w-0 gap-4">
      <div v-if="guild && roster && canManage" class="roster-management flex flex-wrap items-center gap-2">
        <ShadowMemberEditor :guild="guild" :roster="roster.members" reading-layout @saved="loadRoster" />
        <GuildRosterImport :guild-id="guildId" @applied="loadRoster" />
      </div>
      <Card v-if="status === 401" class="grid justify-items-center gap-3 rounded-2xl p-8 text-center shadow-none">
        <p>Войдите, чтобы увидеть список участников.</p>
        <Button as-child>
          <RouterLink :to="{ name: 'login', query: { redirect: route.fullPath } }">Войти в аккаунт</RouterLink>
        </Button>
      </Card>
      <Card v-else-if="error" class="grid justify-items-center gap-3 rounded-2xl p-8 text-center shadow-none">
        <p role="alert">{{ error }}</p>
        <Button variant="outline" @click="guild ? loadRoster() : load()">
          <RefreshCw aria-hidden="true" />
          Повторить
        </Button>
      </Card>
      <Card v-else-if="!guild || !roster" role="status" class="divide-y rounded-2xl shadow-none">
        <span class="sr-only">Загрузка состава…</span>
        <div v-for="n in 3" :key="n" aria-hidden="true" class="flex items-center gap-3 px-5 py-4">
          <Skeleton class="size-11 rounded-xl" />
          <div class="grid flex-1 gap-2">
            <Skeleton class="h-4 w-1/3" />
            <Skeleton class="h-3 w-1/4" />
          </div>
        </div>
      </Card>
      <Card v-else-if="!roster.members.length" class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
        <span class="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
          <UsersRound class="size-6" aria-hidden="true" />
        </span>
        <p class="font-medium">В гильдии пока никого нет.</p>
      </Card>
      <RosterDirectory
        v-else
        :guild="guild"
        :members="roster.members"
        :roles="roster.guild_roles"
        :classes="gameClasses"
        :max-classes="maxClasses"
      />
    </div>
  </JournalFeed>
</template>

<style scoped>
@media (max-width: 22rem) {
  .roster-management {
    display: grid;
  }
}
</style>
