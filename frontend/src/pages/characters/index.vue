<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { LogIn, Plus, UsersRound } from '@lucide/vue';
import { Button, Card, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';
import { GamesCatalogPage } from '@/widgets/games-catalog';
import MyCharacterList from './MyCharacterList.vue';

const site = useSiteContextStore();
const auth = useAuthStore();
const route = useRoute();

onMounted(() => {
  if (site.game && !auth.initialized && !auth.loading) void auth.fetchUser();
});
</script>

<template>
  <GamesCatalogPage v-if="!site.game" my-characters />
  <JournalFeed v-else aria-labelledby="my-characters-heading">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="grid min-w-0 gap-1">
        <h1 id="my-characters-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">
          Ваши персонажи
        </h1>
        <p class="text-sm text-muted-foreground wrap-anywhere">{{ site.game.name }}</p>
      </div>
      <Button v-if="auth.user" as-child class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: 'my-characters-create' }">
          <Plus aria-hidden="true" />
          Добавить персонажа
        </RouterLink>
      </Button>
    </header>

    <MyCharacterList
      v-if="auth.user"
      :key="`${site.game.id}-${auth.user.id}`"
      :game-id="site.game.id"
    />
    <p v-else-if="!auth.initialized" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner class="size-4" />
      Загрузка персонажей…
    </p>
    <Card v-else class="grid justify-items-center gap-4 rounded-2xl px-5 py-12 text-center shadow-none">
      <UsersRound class="size-8 text-muted-foreground" aria-hidden="true" />
      <p class="font-medium">Войдите, чтобы увидеть своих персонажей.</p>
      <Button as-child>
        <RouterLink :to="{ name: 'login', query: { redirect: route.fullPath } }">
          <LogIn aria-hidden="true" />
          Войти
        </RouterLink>
      </Button>
    </Card>
  </JournalFeed>
</template>
