<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ArrowLeft, Crown, Gamepad2, Shield } from '@lucide/vue';
import { Button, Card, Input, Label, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import { gamesApi, type Game, type Server } from '@/shared/api/gamesApi';
import { guildsApi } from '@/shared/api/guildsApi';
import type { ApiError } from '@/shared/api/errors';
import { useSiteContextStore } from '@/stores/siteContext';
import GuildCreationSection from './GuildCreationSection.vue';
import GuildCreationTags from './GuildCreationTags.vue';
import GuildFormSelect from './GuildFormSelect.vue';

const siteContext = useSiteContextStore();
const router = useRouter();
const name = ref('');
const gameId = ref('');
const localizationId = ref('');
const serverId = ref('');
const leaderId = ref('');
const selectedTagIds = ref<number[]>([]);

const games = ref<Game[]>([]);
const servers = ref<Server[]>([]);
const candidates = ref<Character[]>([]);
const loadingGames = ref(true);
const loadingServers = ref(false);
const loadingLeaders = ref(false);
const gamesError = ref('');
const serversError = ref('');
const leadersError = ref('');
const submitting = ref(false);
const submitError = ref('');
const fieldErrors = ref<Record<string, string[]>>({});

const selectedGame = computed(() => games.value.find(game => String(game.id) === gameId.value));
const localizations = computed(() => selectedGame.value?.localizations?.filter(item => item.is_active !== false) ?? []);
function options(items: { id: number; name: string }[]) {
  return items.map(item => ({ value: String(item.id), label: item.name }));
}

const canSubmit = computed(() =>
  !submitting.value && !!name.value.trim() &&
  localizations.value.some(item => String(item.id) === localizationId.value) &&
  servers.value.some(item => String(item.id) === serverId.value) &&
  candidates.value.some(item => String(item.id) === leaderId.value),
);

const tagError = computed(() =>
  Object.entries(fieldErrors.value).find(([key]) => key === 'tag_ids' || key.startsWith('tag_ids.'))?.[1][0],
);

async function loadGames() {
  loadingGames.value = true;
  gamesError.value = '';
  try {
    games.value = await gamesApi.getGames();
    const game = siteContext.game
      ? games.value.find(item => item.id === siteContext.game?.id)
      : games.value[0];
    gameId.value = game ? String(game.id) : '';
  } catch {
    gamesError.value = 'Не удалось загрузить игры.';
  } finally {
    loadingGames.value = false;
  }
}

watch(gameId, () => {
  const first = localizations.value[0];
  localizationId.value = first ? String(first.id) : '';
});

let serverRequest = 0;
async function loadServers() {
  const request = ++serverRequest;
  servers.value = [];
  serverId.value = '';
  serversError.value = '';
  loadingServers.value = !!gameId.value && !!localizationId.value;
  if (!loadingServers.value) return;
  try {
    const list = await gamesApi.getServers(Number(gameId.value), Number(localizationId.value));
    if (request === serverRequest) servers.value = list;
  } catch {
    if (request === serverRequest) serversError.value = 'Не удалось загрузить серверы.';
  } finally {
    if (request === serverRequest) loadingServers.value = false;
  }
}

let leaderRequest = 0;
async function loadLeaders() {
  const request = ++leaderRequest;
  candidates.value = [];
  leaderId.value = '';
  leadersError.value = '';
  loadingLeaders.value = !!gameId.value && !!serverId.value;
  if (!loadingLeaders.value) return;
  try {
    const list = await charactersApi.getCharactersForGuildLeader(Number(gameId.value), Number(serverId.value));
    if (request === leaderRequest) candidates.value = list;
  } catch {
    if (request === leaderRequest) leadersError.value = 'Не удалось загрузить персонажей.';
  } finally {
    if (request === leaderRequest) loadingLeaders.value = false;
  }
}

watch([gameId, localizationId], loadServers);
watch([gameId, serverId], loadLeaders);
onMounted(loadGames);

async function submit() {
  if (!canSubmit.value) return;
  submitting.value = true;
  submitError.value = '';
  fieldErrors.value = {};
  try {
    const guild = await guildsApi.createGuild({
      name: name.value.trim(),
      localization_id: Number(localizationId.value),
      server_id: Number(serverId.value),
      leader_character_id: Number(leaderId.value),
      ...(selectedTagIds.value.length > 0 && { tag_ids: selectedTagIds.value }),
    });
    siteContext.triggerGuildsRefresh();
    if (router.currentRoute.value.name === 'guilds-create') {
      await router.push({ name: 'guild-settings', params: { id: guild.id } });
    }
  } catch (cause) {
    const err = cause as ApiError;
    fieldErrors.value = err.errors ?? {};
    submitError.value = Object.keys(fieldErrors.value).length
      ? 'Проверьте отмеченные поля.'
      : err.message || 'Не удалось создать гильдию.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <JournalFeed aria-labelledby="create-guild-title" class="guild-create">
    <header class="grid justify-items-start gap-3">
      <RouterLink
        :to="{ name: 'guilds' }"
        class="inline-flex min-h-9 items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        Каталог гильдий
      </RouterLink>
      <div class="flex w-full flex-wrap items-center justify-between gap-3">
        <h1 id="create-guild-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Создание гильдии</h1>
        <span v-if="siteContext.game" class="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Gamepad2 class="size-4" aria-hidden="true" />
          {{ siteContext.game.name }}
        </span>
      </div>
    </header>

    <Card class="min-w-0 rounded-2xl shadow-none">
      <form aria-labelledby="create-guild-title" @submit.prevent="submit">
        <GuildCreationSection title="Основные сведения" :icon="Shield">
          <div class="grid min-w-0 gap-2">
            <Label for="guild-name">Название гильдии</Label>
            <Input
              id="guild-name"
              v-model="name"
              required
              maxlength="255"
              :disabled="submitting"
              :aria-invalid="fieldErrors.name ? true : undefined"
              :aria-describedby="fieldErrors.name ? 'guild-name-error' : undefined"
              class="h-11 rounded-lg"
            />
            <p v-if="fieldErrors.name" id="guild-name-error" role="alert" class="text-sm text-destructive">
              {{ fieldErrors.name[0] }}
            </p>
          </div>
          <GuildFormSelect
            v-if="!siteContext.game"
            id="guild-game"
            v-model="gameId"
            label="Игра"
            :options="options(games)"
            :placeholder="loadingGames ? 'Загрузка игр…' : 'Выберите игру'"
            :disabled="submitting || loadingGames || !games.length"
          />
          <div class="server-fields grid min-w-0 gap-4">
            <GuildFormSelect
              id="guild-localization"
              v-model="localizationId"
              label="Локализация"
              :options="options(localizations)"
              :placeholder="loadingGames ? 'Загрузка…' : 'Нет доступных локализаций'"
              :disabled="submitting || !localizations.length"
              :error="fieldErrors.localization_id?.[0]"
            />
            <GuildFormSelect
              id="guild-server"
              v-model="serverId"
              label="Сервер"
              :options="options(servers)"
              :placeholder="loadingServers ? 'Загрузка серверов…' : 'Выберите сервер'"
              :disabled="submitting || !servers.length"
              :error="fieldErrors.server_id?.[0]"
            />
          </div>
          <div v-if="gamesError || serversError" class="flex flex-wrap items-center gap-2">
            <p role="alert" class="text-sm text-destructive">{{ gamesError || serversError }}</p>
            <Button variant="outline" size="sm" @click="gamesError ? loadGames() : loadServers()">Повторить</Button>
          </div>
          <p v-else-if="localizationId && !loadingServers && !servers.length" class="text-sm text-muted-foreground">
            Для этой локализации нет серверов.
          </p>
        </GuildCreationSection>

        <GuildCreationSection
          title="Лидер гильдии"
          :icon="Crown"
          hint="Лидером может стать ваш персонаж на выбранном сервере, если он не состоит в другой гильдии."
          class="border-t"
        >
          <GuildFormSelect
            id="guild-leader"
            v-model="leaderId"
            label="Персонаж"
            :options="options(candidates)"
            :placeholder="!serverId ? 'Сначала выберите сервер' : loadingLeaders ? 'Загрузка персонажей…' : 'Выберите персонажа'"
            :disabled="submitting || !candidates.length"
            :error="fieldErrors.leader_character_id?.[0]"
          />
          <div v-if="leadersError" class="flex flex-wrap items-center gap-2">
            <p role="alert" class="text-sm text-destructive">{{ leadersError }}</p>
            <Button variant="outline" size="sm" @click="loadLeaders">Повторить</Button>
          </div>
          <p v-else-if="serverId && !loadingLeaders && !candidates.length" class="text-sm text-muted-foreground">
            На этом сервере нет подходящих персонажей.
            <RouterLink :to="{ name: 'my-characters-create' }" class="reading-link">Создать персонажа</RouterLink>
          </p>
        </GuildCreationSection>

        <GuildCreationTags v-model="selectedTagIds" :disabled="submitting" :error="tagError" />

        <footer class="grid gap-3 rounded-b-2xl border-t bg-muted/20 px-5 py-4 sm:px-7">
          <p v-if="submitError" role="alert" class="text-sm text-destructive">{{ submitError }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <Button as-child variant="outline" class="min-h-11 rounded-lg">
              <RouterLink :to="{ name: 'guilds' }">Отмена</RouterLink>
            </Button>
            <Button type="submit" :disabled="!canSubmit" class="min-h-11 rounded-lg">
              <Spinner v-if="submitting" class="size-4" />
              {{ submitting ? 'Создание…' : 'Создать гильдию' }}
            </Button>
          </div>
        </footer>
      </form>
    </Card>
  </JournalFeed>
</template>

<style scoped>
.guild-create {
  container-type: inline-size;
  max-width: 58rem;
}

@container (min-width: 32rem) {
  .server-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
