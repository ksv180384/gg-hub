<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ArrowLeft, Gamepad2 } from '@lucide/vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import type { ApiError } from '@/shared/api/errors';
import { gamesApi, type Game } from '@/shared/api/gamesApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import CharacterForm from './CharacterForm.vue';

const props = defineProps<{ characterId?: string }>();
const site = useSiteContextStore();
const router = useRouter();
const listRoute = { name: 'my-characters' };
const character = ref<Character | null>(null);
const game = ref<Game | null>(null);
const loading = ref(true);
const failed = ref(false);
const retry = ref(0);
const editing = computed(() => props.characterId !== undefined);
const needsGame = computed(() => !editing.value && !site.game);

watch([() => props.characterId, () => site.game?.id, retry], async ([rawId, siteGameId], _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  failed.value = false;
  loading.value = true;
  character.value = null;
  game.value = null;
  let profile: Character | null = null;
  try {
    if (rawId !== undefined) {
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id < 1) {
        await router.replace(listRoute);
        return;
      }
      profile = await charactersApi.getCharacter(id);
      if (!current) return;
      if (profile.id !== id || !profile.game_id) {
        await router.replace(listRoute);
        return;
      }
    }
    const gameId = profile?.game_id ?? siteGameId;
    if (!gameId) return;
    const detail = await gamesApi.getGame(gameId);
    if (current) {
      character.value = profile;
      game.value = detail;
    }
  } catch (cause) {
    if (!current) return;
    if (rawId !== undefined && !profile && (cause as ApiError)?.status === 404) {
      await router.replace(listRoute);
    } else {
      failed.value = true;
    }
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: typeof window !== 'undefined' });
</script>

<template>
  <JournalFeed>
    <header class="grid min-w-0 gap-3">
      <RouterLink
        :to="listRoute"
        class="inline-flex min-h-9 items-center gap-2 justify-self-start rounded text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        Ваши персонажи
      </RouterLink>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h1 id="character-editor-title" class="text-2xl font-semibold tracking-tight wrap-anywhere md:text-3xl">
          {{ editing ? 'Редактирование персонажа' : 'Новый персонаж' }}
        </h1>
        <span v-if="game?.name || site.game?.name" class="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Gamepad2 class="size-4 shrink-0" aria-hidden="true" />
          {{ game?.name || site.game?.name }}
        </span>
      </div>
    </header>

    <Card v-if="needsGame" class="grid justify-items-center gap-4 rounded-2xl p-8 text-center shadow-none">
      <Gamepad2 class="size-8 text-muted-foreground" aria-hidden="true" />
      <p>Выберите игру, чтобы добавить персонажа.</p>
      <Button as-child variant="outline">
        <RouterLink :to="listRoute">Выбрать игру</RouterLink>
      </Button>
    </Card>
    <Card v-else-if="loading" role="status" class="grid gap-5 rounded-2xl p-5 shadow-none sm:p-7">
      <span class="sr-only">Загрузка формы персонажа…</span>
      <Skeleton class="h-6 w-44" />
      <Skeleton class="h-11 w-full" />
      <Skeleton class="h-11 w-2/3" />
    </Card>
    <Card v-else-if="failed" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
      <p role="alert">Не удалось загрузить форму персонажа.</p>
      <Button variant="outline" @click="retry++">Повторить</Button>
    </Card>
    <CharacterForm
      v-else-if="game"
      :key="character?.id ?? 'create'"
      :game="game"
      :character="character"
      @saved="router.push(listRoute)"
    />
  </JournalFeed>
</template>
