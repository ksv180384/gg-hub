<script setup lang="ts">
import { Gamepad2, RefreshCw } from '@lucide/vue';
import { GameCatalogCard } from '@/entities/game';
import { useGamesCatalog } from '@/features/games-catalog';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';

defineProps<{ myCharacters?: boolean }>();

const { games, loading, error, loadGames } = useGamesCatalog();
</script>

<template>
  <JournalFeed class="games-catalog">
    <header class="catalog-intro">
      <div class="relative z-10">
        <h1 class="catalog-title font-semibold tracking-tight">
          {{ myCharacters ? 'Ваши персонажи' : 'Выберите игру' }}
        </h1>
        <p class="mt-3 max-w-[28ch] text-sm leading-relaxed text-stone-200 sm:max-w-none sm:text-base">
          {{ myCharacters ? 'Выберите игру, чтобы управлять своими персонажами.' : 'У каждой игры свой журнал и каталог гильдий.' }}
        </p>
      </div>
    </header>

    <Card v-if="loading" role="status" class="overflow-hidden rounded-2xl shadow-none">
      <span class="sr-only">Загрузка игр…</span>
      <div v-for="row in 2" :key="row" aria-hidden="true" class="flex items-center gap-5 border-b p-4 last:border-0">
        <Skeleton class="aspect-video w-24 shrink-0 rounded-lg motion-reduce:animate-none sm:w-48" />
        <Skeleton class="h-5 w-32 max-w-full motion-reduce:animate-none" />
      </div>
    </Card>
    <Card v-else-if="error" class="grid justify-items-center gap-4 rounded-2xl px-5 py-10 text-center shadow-none">
      <p role="alert" class="font-medium">Не удалось загрузить игры.</p>
      <Button variant="outline" @click="loadGames">
        <RefreshCw aria-hidden="true" />
        Попробовать снова
      </Button>
    </Card>
    <Card v-else-if="games.length" class="overflow-hidden rounded-2xl shadow-none">
      <ul aria-label="Игровые сообщества" class="divide-y">
        <li v-for="game in games" :key="game.id">
          <GameCatalogCard :game="game" :my-characters="myCharacters" />
        </li>
      </ul>
    </Card>
    <Card v-else class="grid justify-items-center gap-3 rounded-2xl px-5 py-10 text-center shadow-none">
      <Gamepad2 class="size-7 text-muted-foreground" aria-hidden="true" />
      <p class="font-medium">В каталоге пока нет игр.</p>
    </Card>
  </JournalFeed>
</template>

<style scoped>
.games-catalog {
  gap: clamp(1rem, 2vw, 1.5rem);
}

.catalog-intro {
  position: relative;
  isolation: isolate;
  display: grid;
  align-content: center;
  min-height: clamp(9rem, 18vw, 12rem);
  overflow: hidden;
  padding: clamp(1.25rem, 4vw, 3rem);
  border: 1px solid var(--border);
  border-radius: 1rem;
  background: #17191c;
  color: #faf9f6;
}

.catalog-intro::before {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, #17191c 4%, rgb(23 25 28 / 96%) 27%, rgb(23 25 28 / 40%) 62%, transparent),
    url('/assets/images/1_2.webp') right 46% / 76% auto no-repeat;
  content: '';
}

.catalog-title {
  font-size: clamp(1.875rem, 4vw, 3rem);
  line-height: 1.05;
}

@media (max-width: 36rem) {
  .catalog-intro::before {
    background-size: cover, cover;
  }
}
</style>
