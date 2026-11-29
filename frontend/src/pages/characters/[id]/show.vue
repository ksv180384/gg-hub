<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ArrowUpRight, Crown, Gamepad2, Globe, Search, Server, Shield } from '@lucide/vue';
import { CharacterClassBadge } from '@/entities/character';
import CharacterTags from '@/entities/character/ui/CharacterTags.vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import type { ApiError } from '@/shared/api/errors';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import CharacterInviteDialog from '../CharacterInviteDialog.vue';

const route = useRoute();
const router = useRouter();
const site = useSiteContextStore();
const gameId = computed(() => site.game?.id);
const characterId = computed(() => Number(route.params.id));
const character = ref<Character | null>(null);
const loading = ref(true);
const failed = ref(false);
const retry = ref(0);

const previousPath = String(router.options.history.state.back ?? '');
const fromMyCharacters = previousPath.split(/[?#]/, 1)[0] === '/my-characters';
const listLink = fromMyCharacters || previousPath.startsWith('/characters?')
  ? previousPath
  : { name: 'game-characters' };

watch([gameId, characterId, retry], async ([game, id], _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  character.value = null;
  failed.value = false;
  loading.value = Boolean(game && Number.isSafeInteger(id) && id > 0);
  if (!loading.value || !game) return;

  try {
    const profile = await charactersApi.getGameCharacter(game, id);
    if (current && profile.id === id) character.value = profile;
  } catch (cause) {
    if (current) failed.value = (cause as ApiError)?.status !== 404;
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: typeof window !== 'undefined' });
</script>

<template>
  <JournalFeed aria-label="Профиль персонажа">
    <RouterLink
      :to="listLink"
      class="inline-flex min-h-9 items-center gap-2 justify-self-start rounded text-sm text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      {{ fromMyCharacters ? 'Ваши персонажи' : 'Каталог персонажей' }}
    </RouterLink>

    <Card v-if="!site.game" class="grid justify-items-center gap-4 rounded-2xl p-8 text-center shadow-none">
      <Gamepad2 class="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 class="text-xl font-semibold">Выберите игру</h1>
      <p class="text-sm text-muted-foreground">Профили персонажей доступны в каталоге игры.</p>
      <Button as-child variant="outline">
        <RouterLink :to="{ name: 'games' }">К выбору игры</RouterLink>
      </Button>
    </Card>

    <Card v-else-if="loading" role="status" class="grid gap-6 rounded-2xl p-5 shadow-none sm:p-8">
      <span class="sr-only">Загрузка персонажа</span>
      <div class="flex items-center gap-4">
        <Skeleton class="size-20 shrink-0 rounded-2xl sm:size-24" />
        <div class="grid flex-1 gap-3">
          <Skeleton class="h-4 w-1/4" />
          <Skeleton class="h-7 w-2/3" />
        </div>
      </div>
      <Skeleton class="h-16 w-full rounded-xl" />
    </Card>

    <Card v-else-if="failed" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
      <h1 role="alert" class="text-xl font-semibold">Не удалось загрузить профиль</h1>
      <Button variant="outline" @click="retry++">Повторить</Button>
    </Card>

    <Card v-else-if="!character" class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
      <Search class="size-7 text-muted-foreground" aria-hidden="true" />
      <h1 class="text-xl font-semibold">Персонаж не найден</h1>
      <p class="text-sm text-muted-foreground">Проверьте имя персонажа в каталоге этой игры.</p>
    </Card>

    <Card v-else class="min-w-0 overflow-hidden rounded-2xl shadow-none">
      <header class="flex flex-wrap items-center justify-between gap-5 p-5 sm:p-8">
        <div class="flex min-w-0 flex-[1_1_18rem] items-center gap-4 sm:gap-5">
          <Avatar
            :src="storageImageUrl(character.avatar_url)"
            alt=""
            aria-hidden="true"
            :fallback="character.name.slice(0, 2).toUpperCase()"
            class="size-20 rounded-2xl border sm:size-24"
            fallback-class="rounded-none bg-muted text-2xl font-semibold text-muted-foreground sm:text-3xl"
          />
          <div class="grid min-w-0 gap-1.5">
            <p class="text-sm text-muted-foreground wrap-anywhere">{{ site.game.name }}</p>
            <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
              {{ character.name }}
            </h1>
            <span v-if="character.is_main" class="inline-flex items-center gap-1.5 text-xs font-medium">
              <Crown class="size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              Основной персонаж
            </span>
          </div>
        </div>
        <CharacterInviteDialog
          v-if="!character.guild"
          :key="character.id"
          :character="character"
          :game-id="site.game.id"
        />
      </header>

      <dl class="profile-facts grid gap-x-6 gap-y-4 border-t bg-muted/25 px-5 py-5 sm:px-8">
        <div v-if="character.localization?.name" class="min-w-0">
          <dt class="flex items-center gap-2 text-xs text-muted-foreground">
            <Globe class="size-4" aria-hidden="true" />
            Локализация
          </dt>
          <dd class="mt-1.5 text-sm font-semibold wrap-anywhere">{{ character.localization.name }}</dd>
        </div>
        <div v-if="character.server?.name" class="min-w-0">
          <dt class="flex items-center gap-2 text-xs text-muted-foreground">
            <Server class="size-4" aria-hidden="true" />
            Сервер
          </dt>
          <dd class="mt-1.5 text-sm font-semibold wrap-anywhere">{{ character.server.name }}</dd>
        </div>
        <div class="min-w-0">
          <dt class="flex items-center gap-2 text-xs text-muted-foreground">
            <Shield class="size-4" aria-hidden="true" />
            Гильдия
          </dt>
          <dd class="mt-1.5 text-sm font-semibold">
            <RouterLink
              v-if="character.guild"
              :to="{ name: 'guild-info', params: { id: character.guild.id } }"
              class="reading-link inline-flex max-w-full items-baseline gap-1.5 rounded"
            >
              <span class="wrap-anywhere">{{ character.guild.name }}</span>
              <ArrowUpRight class="size-3.5 shrink-0 self-center" aria-hidden="true" />
            </RouterLink>
            <span v-else class="font-normal text-muted-foreground">Без гильдии</span>
          </dd>
        </div>
      </dl>

      <div
        v-if="character.game_classes?.length || character.tags?.length"
        class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] items-start gap-5 border-t p-5 sm:p-8"
      >
        <section v-if="character.game_classes?.length" aria-labelledby="character-classes" class="grid min-w-0 gap-2.5">
          <h2 id="character-classes" class="text-sm font-semibold">Классы</h2>
          <ul class="flex flex-wrap gap-2">
            <li
              v-for="gameClass in character.game_classes"
              :key="gameClass.id"
              class="inline-flex max-w-full items-center rounded-lg border bg-muted/30 px-2.5 py-1.5 wrap-anywhere"
            >
              <CharacterClassBadge :game-class="gameClass" />
            </li>
          </ul>
        </section>
        <section v-if="character.tags?.length" aria-labelledby="character-tags" class="grid min-w-0 gap-2.5">
          <h2 id="character-tags" class="text-sm font-semibold">Теги</h2>
          <CharacterTags :tags="character.tags" show-all />
        </section>
      </div>
    </Card>
  </JournalFeed>
</template>

<style scoped>
.profile-facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr));
}
</style>
