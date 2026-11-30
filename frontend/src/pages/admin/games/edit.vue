<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Gamepad2, Globe2, Layers, Server, Settings2 } from '@lucide/vue';
import { gamesApi, type Game } from '@/shared/api/gamesApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Button, Spinner } from '@/shared/ui';
import GameEditTab from './edit/GameEditTab.vue';
import GameClassesTab from './edit/GameClassesTab.vue';
import GameLocalizationsTab from './edit/GameLocalizationsTab.vue';
import GameServersTab from './edit/GameServersTab.vue';

const route = useRoute();
const router = useRouter();
const gameId = computed(() => Number(route.params.id));
const game = ref<Game | null>(null);
const loading = ref(true);
const error = ref('');
const sections = [
  { id: 'game', label: 'Основное', icon: Settings2, panel: GameEditTab },
  { id: 'classes', label: 'Классы', icon: Layers, panel: GameClassesTab },
  { id: 'localizations', label: 'Локализации', icon: Globe2, panel: GameLocalizationsTab },
  { id: 'servers', label: 'Серверы', icon: Server, panel: GameServersTab },
] as const;
const current = computed(() => sections.find(section => section.id === route.query.section) ?? sections[0]);
const counts = computed(() => ({
  game: null,
  classes: game.value?.game_classes?.length ?? 0,
  localizations: game.value?.localizations?.length ?? 0,
  servers: game.value?.localizations?.reduce((sum, loc) => sum + (loc.servers?.length ?? 0), 0) ?? 0,
}));

async function loadGame() {
  const id = gameId.value;
  if (!Number.isInteger(id) || id < 1) {
    await router.replace('/admin/games');
    return;
  }

  loading.value = true;
  error.value = '';
  game.value = null;
  try {
    const updated = await gamesApi.getGame(id);
    if (id === gameId.value) game.value = updated;
  } catch (cause) {
    if (id !== gameId.value) return;
    if ((cause as { status?: number }).status === 404) {
      await router.replace('/admin/games');
    } else {
      error.value = getErrorMessage(cause, { fallback: 'Не удалось загрузить игру' });
    }
  } finally {
    if (id === gameId.value) loading.value = false;
  }
}

function onGameUpdated(updated: Game) {
  if (updated.id === gameId.value) game.value = updated;
}

watch(gameId, loadGame, { immediate: true });
</script>

<template>
  <div class="container py-6 md:py-10">
    <div class="mx-auto max-w-5xl space-y-6">
      <RouterLink
        to="/admin/games"
        class="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        К списку игр
      </RouterLink>

      <header class="flex items-center gap-4 border-b pb-6">
        <div class="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/60 sm:size-16">
          <img
            v-if="game?.image_thumb || game?.image"
            :src="storageImageUrl(game.image_thumb || game.image)"
            alt=""
            class="size-full object-contain"
          />
          <Gamepad2 v-else class="size-7 text-muted-foreground" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">Редактировать игру</h1>
          <p v-if="game" class="mt-1 break-words text-muted-foreground">{{ game.name }}</p>
        </div>
      </header>

      <div v-if="loading" role="status" class="flex items-center gap-2 py-6 text-muted-foreground">
        <Spinner class="size-4" />
        Загрузка игры…
      </div>
      <div v-else-if="error" class="space-y-3 rounded-xl border p-5">
        <p role="alert">{{ error }}</p>
        <Button variant="outline" @click="loadGame">Попробовать снова</Button>
      </div>
      <div v-else-if="game" class="grid items-start gap-5 md:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Разделы редактирования"
          class="grid grid-cols-2 gap-1 rounded-xl border bg-muted/30 p-1.5 md:sticky md:top-20 md:grid-cols-1"
        >
          <RouterLink
            v-for="section in sections"
            :key="section.id"
            :to="{ query: { ...route.query, section: section.id } }"
            custom
            v-slot="{ href, navigate }"
          >
            <a
              :href="href"
              :aria-current="current.id === section.id ? 'page' : undefined"
              class="flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-3 text-sm font-medium transition-colors"
              :class="current.id === section.id
                ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'"
              @click="navigate"
            >
              <component :is="section.icon" class="size-4 shrink-0" aria-hidden="true" />
              <span>{{ section.label }}</span>
              <span
                v-if="counts[section.id] !== null"
                class="ml-auto text-xs tabular-nums text-muted-foreground"
              >
                {{ counts[section.id] }}
              </span>
            </a>
          </RouterLink>
        </nav>

        <div class="min-w-0">
          <KeepAlive>
            <component :is="current.panel" :game="game" @update:game="onGameUpdated" />
          </KeepAlive>
        </div>
      </div>
    </div>
  </div>
</template>
