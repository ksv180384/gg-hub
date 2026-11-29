<script setup lang="ts">
import { computed, inject, ref, useId } from 'vue';
import { ArrowUpRight, Globe } from '@lucide/vue';
import type { GameCatalogItem } from '@/shared/api/gamesApi';
import { getGameSiteUrl } from '@/shared/lib/gameSiteUrl';
import { getMainSiteOrigin, mainSiteOriginSsrKey } from '@/shared/lib/mainSiteOriginSsr';

const props = defineProps<{
  game: GameCatalogItem;
  myCharacters?: boolean;
}>();

const mainOrigin = getMainSiteOrigin(inject(mainSiteOriginSsrKey, undefined));
const gameUrl = computed(() => getGameSiteUrl(props.game.slug, mainOrigin));
const gameHost = computed(() => new URL(gameUrl.value).host);
const titleId = useId();
const hostId = useId();
const failedImage = ref<string | null>(null);
const initials = computed(() => props.game.name.trim().split(/\s+/)
  .slice(0, 2)
  .map(word => Array.from(word)[0]?.toUpperCase())
  .join(''));
</script>

<template>
  <a
    :href="myCharacters ? gameUrl + '/my-characters' : gameUrl"
    :aria-labelledby="titleId"
    :aria-describedby="hostId"
    class="game-choice group grid min-w-0 items-center text-card-foreground no-underline hover:bg-muted/35 focus-visible:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  >
    <div class="grid aspect-video place-items-center overflow-hidden rounded-lg border bg-muted">
      <img
        v-if="game.image_preview && game.image_preview !== failedImage"
        :src="game.image_preview"
        alt=""
        decoding="async"
        class="size-full object-contain"
        @error="failedImage = game.image_preview"
      >
      <span v-else aria-hidden="true" class="text-xl font-semibold tracking-tight text-muted-foreground sm:text-3xl">
        {{ initials }}
      </span>
    </div>
    <div class="min-w-0">
      <h2 :id="titleId" class="game-title font-semibold tracking-tight wrap-anywhere">{{ game.name }}</h2>
      <span :id="hostId" class="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground sm:mt-2 sm:text-sm">
        <Globe class="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
        <span class="wrap-anywhere">{{ gameHost }}</span>
      </span>
    </div>
    <span aria-hidden="true" class="flex items-center gap-3 justify-self-end">
      <span class="hidden text-sm font-medium text-muted-foreground md:block">
        {{ myCharacters ? 'Мои персонажи' : 'Открыть сообщество' }}
      </span>
      <span class="grid size-8 place-items-center rounded-full border bg-card transition-colors group-hover:bg-foreground group-hover:text-background group-focus-visible:bg-foreground group-focus-visible:text-background sm:size-10">
        <ArrowUpRight class="size-4 sm:size-5" />
      </span>
    </span>
  </a>
</template>

<style scoped>
.game-choice {
  grid-template-columns: clamp(5.25rem, 27vw, 14rem) minmax(0, 1fr) auto;
  gap: clamp(0.75rem, 2.4vw, 2rem);
  padding: clamp(0.75rem, 2vw, 1.25rem);
}

.game-title {
  font-size: clamp(1rem, 2.3vw, 1.5rem);
  line-height: 1.2;
}
</style>
