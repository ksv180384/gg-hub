<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter, type LocationQueryValue } from 'vue-router';
import { Gamepad2, Search, SlidersHorizontal, UsersRound } from '@lucide/vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import { gamesApi, type Game, type Server } from '@/shared/api/gamesApi';
import { tagsApi, type Tag } from '@/shared/api/tagsApi';
import { isRosterCommonTag } from '@/shared/lib/rosterTagDisplay';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Button, Card, Input, Label, MultiSelect, Skeleton, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import DirectoryCharacterCard from './DirectoryCharacterCard.vue';

const route = useRoute();
const router = useRouter();
const site = useSiteContextStore();
const gameDetail = ref<Game | null>(null);
const tags = ref<Tag[]>([]);
const characters = ref<Character[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const failed = ref(false);

function queryIds(value: LocationQueryValue | LocationQueryValue[] | undefined): number[] {
  const parts = Array.isArray(value) ? value : [value];
  const ids = parts.flatMap(part => (part ?? '').split(',')).map(Number);
  return [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))];
}

const name = ref(typeof route.query.name === 'string' ? route.query.name : '');
const localizationIds = ref(queryIds(route.query.localization_ids));
const serverIds = ref(queryIds(route.query.server_ids));
const classIds = ref(queryIds(route.query.game_class_ids));
const tagIds = ref(queryIds(route.query.common_tag_ids));
const extraCount = computed(() => [localizationIds, serverIds, classIds, tagIds]
  .filter(filter => filter.value.length > 0).length);
const filtersOpen = ref(extraCount.value > 0);
const hasFilters = computed(() => Boolean(name.value.trim() || extraCount.value));

const localizations = computed(() => gameDetail.value?.localizations?.filter(loc => loc.is_active !== false) ?? []);
const localizationOptions = computed(() => localizations.value.map(loc => ({ value: loc.id, label: loc.name })));
const serverOptions = computed(() => {
  const servers = new Map<number, Server>();
  for (const localization of localizations.value) {
    if (localizationIds.value.includes(localization.id)) {
      for (const server of localization.servers ?? []) servers.set(server.id, server);
    }
  }
  return [...servers.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    .map(server => ({ value: server.id, label: server.name }));
});
const maxClasses = computed(() => Math.max(1, gameDetail.value?.max_classes_per_character ?? 1));
const classOptions = computed(() => (gameDetail.value?.game_classes ?? [])
  .map(item => ({
    value: item.id,
    label: item.name_ru || item.name,
    imageUrl: storageImageUrl(item.image_thumb),
  }))
  .sort((a, b) => a.label.localeCompare(b.label, 'ru')));
const tagOptions = computed(() => tags.value
  .filter(tag => !tag.is_hidden && isRosterCommonTag(tag))
  .map(tag => ({ value: tag.id, label: tag.name }))
  .sort((a, b) => a.label.localeCompare(b.label, 'ru')));

function allowed(ids: number[], options: { value: number }[]) {
  const valid = new Set(options.map(option => option.value));
  return ids.filter(id => valid.has(id));
}

function changeLocalizations(values: (number | string)[]) {
  localizationIds.value = values.map(Number);
  serverIds.value = allowed(serverIds.value, serverOptions.value);
}

function resetFilters() {
  name.value = '';
  localizationIds.value = [];
  serverIds.value = [];
  classIds.value = [];
  tagIds.value = [];
}

const apiFilters = computed(() => ({
  name: name.value.trim(),
  localization_ids: localizationIds.value,
  server_ids: serverIds.value,
  game_class_ids: classIds.value,
}));

function syncQuery() {
  if (route.name !== 'game-characters') return;
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...apiFilters.value, common_tag_ids: tagIds.value })) {
    if (value.length) query[key] = Array.isArray(value) ? value.join(',') : value;
  }
  void router.replace({ query });
}

const visibleCharacters = computed(() => {
  if (!tagIds.value.length) return characters.value;
  return characters.value.filter(character => {
    const assigned = new Set(character.tags?.map(tag => tag.id));
    return tagIds.value.every(id => assigned.has(id));
  });
});

let active = true;
let ready = false;
let request = 0;
let timer: ReturnType<typeof setTimeout>;

async function loadCharacters() {
  if (!site.game || !active) return;
  const current = ++request;
  failed.value = false;
  refreshing.value = true;
  try {
    const list = await charactersApi.getGameCharacters(site.game.id, apiFilters.value);
    if (current === request) characters.value = list;
  } catch {
    if (current === request) failed.value = true;
  } finally {
    if (current === request) {
      loading.value = false;
      refreshing.value = false;
    }
  }
}

onMounted(async () => {
  if (!site.game) return;
  const [gameResult, tagsResult] = await Promise.allSettled([
    gamesApi.getGame(site.game.id),
    tagsApi.getTags(false),
  ]);
  if (!active) return;

  if (gameResult.status === 'fulfilled') {
    gameDetail.value = gameResult.value;
    // Старые ссылки могут содержать сервер без локализации.
    if (serverIds.value.length && !localizationIds.value.length) {
      localizationIds.value = localizations.value
        .filter(loc => loc.servers?.some(server => serverIds.value.includes(server.id)))
        .map(loc => loc.id);
    }
    changeLocalizations(allowed(localizationIds.value, localizationOptions.value));
    classIds.value = allowed(classIds.value, classOptions.value).slice(0, maxClasses.value);
  }
  if (tagsResult.status === 'fulfilled') {
    tags.value = tagsResult.value;
    tagIds.value = allowed(tagIds.value, tagOptions.value);
  }

  await nextTick();
  if (!active) return;
  ready = true;
  syncQuery();
  await loadCharacters();
});

watch(apiFilters, () => {
  if (!ready) return;
  request++;
  refreshing.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    syncQuery();
    void loadCharacters();
  }, 350);
});

watch(tagIds, () => {
  if (ready) syncQuery();
});

onBeforeUnmount(() => {
  active = false;
  request++;
  clearTimeout(timer);
});
</script>

<template>
  <JournalFeed aria-labelledby="characters-title">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="grid gap-1">
        <h1 id="characters-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Персонажи</h1>
        <p v-if="site.game" class="text-sm text-muted-foreground">{{ site.game.name }}</p>
      </div>
      <Button v-if="site.game" as-child variant="outline" class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: 'my-characters' }">
          <UsersRound aria-hidden="true" />
          Мои персонажи
        </RouterLink>
      </Button>
    </header>

    <Card v-if="!site.game" class="grid justify-items-center gap-4 rounded-2xl p-8 text-center shadow-none">
      <Gamepad2 class="size-8 text-muted-foreground" aria-hidden="true" />
      <p>Выберите игру, чтобы посмотреть её персонажей.</p>
      <Button as-child>
        <RouterLink :to="{ name: 'games' }">Выбрать игру</RouterLink>
      </Button>
    </Card>

    <template v-else>
      <Card role="search" aria-label="Поиск персонажей" class="min-w-0 rounded-2xl p-4 shadow-none sm:p-5">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-0 flex-[1_1_10rem]">
            <Label for="character-search" class="sr-only">Имя персонажа</Label>
            <Search
              class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="character-search"
              v-model="name"
              type="search"
              placeholder="Поиск по имени"
              class="h-11 rounded-lg pl-10"
            />
          </div>
          <Button
            variant="outline"
            class="h-11 rounded-lg aria-expanded:bg-muted"
            aria-controls="character-filters"
            :aria-expanded="filtersOpen"
            @click="filtersOpen = !filtersOpen"
          >
            <SlidersHorizontal aria-hidden="true" />
            Фильтры
            <span v-if="extraCount" class="rounded-full bg-foreground px-1.5 text-xs text-background">
              {{ extraCount }}
            </span>
          </Button>
        </div>

        <div
          v-show="filtersOpen"
          id="character-filters"
          class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] items-start gap-3 border-t pt-4"
        >
          <div class="grid min-w-0 gap-1.5">
            <Label for="character-localization">Локализация</Label>
            <MultiSelect
              trigger-id="character-localization"
              :model-value="localizationIds"
              :options="localizationOptions"
              :disabled="!localizationOptions.length"
              placeholder="Все локализации"
              search-placeholder="Поиск локализации"
              empty-text="Нет локализаций"
              trigger-class="h-10"
              content-class="reading-theme"
              @update:model-value="changeLocalizations"
            />
          </div>
          <div class="grid min-w-0 gap-1.5">
            <Label for="character-server">Сервер</Label>
            <MultiSelect
              trigger-id="character-server"
              :model-value="serverIds"
              :options="serverOptions"
              :disabled="!serverOptions.length"
              :placeholder="localizationIds.length ? 'Все серверы' : 'Выберите локализацию'"
              search-placeholder="Поиск сервера"
              empty-text="Нет серверов"
              trigger-class="h-10"
              content-class="reading-theme"
              @update:model-value="serverIds = $event.map(Number)"
            />
          </div>
          <div class="grid min-w-0 gap-1.5">
            <Label for="character-classes">Классы</Label>
            <MultiSelect
              trigger-id="character-classes"
              :model-value="classIds"
              :options="classOptions"
              :disabled="!classOptions.length"
              :max-selected="maxClasses"
              hide-actions
              placeholder="Все классы"
              search-placeholder="Поиск класса"
              empty-text="Нет классов"
              trigger-class="h-10"
              content-class="reading-theme"
              @update:model-value="classIds = $event.map(Number)"
            />
          </div>
          <div class="grid min-w-0 gap-1.5">
            <Label for="character-tags">Общие теги</Label>
            <MultiSelect
              trigger-id="character-tags"
              :model-value="tagIds"
              :options="tagOptions"
              :disabled="!tagOptions.length"
              placeholder="Все теги"
              search-placeholder="Поиск тега"
              empty-text="Нет общих тегов"
              trigger-class="h-10"
              content-class="reading-theme"
              @update:model-value="tagIds = $event.map(Number)"
            />
          </div>
        </div>
      </Card>

      <div class="grid min-w-0 gap-3">
        <div class="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <p role="status" class="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <template v-if="loading || refreshing">
              <Spinner class="size-4" />
              Загрузка персонажей…
            </template>
            <template v-else-if="!failed">
              Найдено персонажей <strong class="text-foreground tabular-nums">{{ visibleCharacters.length }}</strong>
            </template>
          </p>
          <Button v-if="hasFilters" variant="ghost" size="sm" @click="resetFilters">Сбросить фильтры</Button>
        </div>

        <div v-if="loading" class="character-grid" aria-hidden="true">
          <Card v-for="i in 2" :key="i" class="grid gap-5 rounded-2xl p-5 shadow-none">
            <div class="flex items-center gap-3.5">
              <Skeleton class="size-14 rounded-xl" />
              <Skeleton class="h-5 w-2/5" />
            </div>
            <Skeleton class="h-4 w-2/3" />
          </Card>
        </div>
        <Card v-else-if="failed" class="grid justify-items-start gap-3 rounded-2xl p-6 shadow-none">
          <p role="alert">Не удалось загрузить персонажей.</p>
          <Button variant="outline" @click="loadCharacters">Повторить</Button>
        </Card>
        <div v-else-if="visibleCharacters.length" class="character-grid" :aria-busy="refreshing">
          <DirectoryCharacterCard
            v-for="character in visibleCharacters"
            :key="character.id"
            :character="character"
          />
        </div>
        <Card v-else-if="!refreshing" class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
          <UsersRound class="size-8 text-muted-foreground" aria-hidden="true" />
          <p class="font-medium">
            {{ hasFilters ? 'По этим фильтрам персонажей не найдено.' : 'В каталоге пока нет персонажей.' }}
          </p>
        </Card>
      </div>
    </template>
  </JournalFeed>
</template>

<style scoped>
.character-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  gap: 1rem;
}
</style>
