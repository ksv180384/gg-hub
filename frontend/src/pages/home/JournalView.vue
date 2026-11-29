<script setup lang="ts">
import JournalPostCard from '@/shared/ui/post/JournalPostCard.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { postsApi, type Post } from '@/shared/api/postsApi';
import { Skeleton } from '@/shared/ui';
import { ref, computed, onMounted, watch } from 'vue';
import { useSiteContextStore } from '@/stores/siteContext';
import { useSsrPageDataStore } from '@/stores/ssrPageData';
import { isHydrating } from '@/ssr/hydrationFlag';
import { applyPageSeo, getSiteOrigin } from '@/shared/lib/usePageSeo';

const siteContext = useSiteContextStore();
const ssrPageData = useSsrPageDataStore();
const game = computed(() => siteContext.game);

const posts = ref<Post[]>(ssrPageData.journalPosts ?? []);
const loading = ref(!ssrPageData.journalPosts);

const siteOrigin = getSiteOrigin();

let cleanupSeo: (() => void) | null = null;

async function loadJournal() {
  const g = game.value;
  if (!g?.id) {
    posts.value = [];
    ssrPageData.setJournalPosts([]);
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    posts.value = await postsApi.getGlobalJournalPosts(g.id);
    ssrPageData.setJournalPosts(posts.value);
  } catch {
    posts.value = [];
    ssrPageData.setJournalPosts([]);
  } finally {
    loading.value = false;
  }
}

watch(() => game.value?.id, () => {
  if (import.meta.env.SSR || isHydrating()) return;
  loadJournal();
});

onMounted(() => {
  if (ssrPageData.journalPosts == null) {
    void loadJournal();
  }
});

watch(
  () => game.value?.name,
  (name) => {
    if (typeof window === 'undefined') return;

    const gameName = name?.trim();
    const title = gameName ? `Журнал — ${gameName} — gg-hub` : 'Журнал — gg-hub';
    const description = gameName
      ? `Журнал gg-hub: новости, гайды и обновления по игре ${gameName}. Следите за событиями и публикациями сообщества.`
      : 'Журнал gg-hub: новости, гайды и обновления. Следите за событиями и публикациями сообщества.';
    const keywords = gameName
      ? `журнал ${gameName}, новости ${gameName}, гайды ${gameName}, ${gameName} гильдии, gg-hub`
      : 'журнал, новости, гайды, MMORPG, gg-hub';
    const canonicalUrl = `${siteOrigin}/`;

    // Обновляем мета при смене игры (или первичной загрузке контекста).
    cleanupSeo?.();
    cleanupSeo = applyPageSeo({
      title,
      description,
      canonicalUrl,
      keywords,
      ogType: 'website',
    });
  },
  { immediate: true },
);

async function recordPlayback(post: Post) {
  const result = await postsApi.getGlobalPost(post.id);
  if (result.views_count != null) post.views_count = result.views_count;
}

function postTo(post: Post) {
  return { name: 'global-post-show' as const, params: { postId: String(post.id) } };
}

function commentsTo(post: Post) {
  return { ...postTo(post), hash: '#comments' };
}
</script>

<template>
  <JournalFeed aria-labelledby="journal-heading">
    <h1 id="journal-heading" class="sr-only">Публикации сообщества</h1>
    <p v-if="!game?.id" class="text-sm text-muted-foreground">
      Выберите игру для просмотра журнала.
    </p>
    <div v-else-if="loading" class="space-y-5 rounded-xl border bg-card p-6" role="status" aria-busy="true">
      <span class="sr-only">Загрузка публикаций</span>
      <Skeleton class="h-10 w-4/5" />
      <Skeleton class="h-7 w-48" />
      <Skeleton class="aspect-video w-full rounded-lg" />
    </div>
    <p v-else-if="posts.length === 0" class="rounded-xl border bg-card p-6 text-muted-foreground">
      В журнале пока нет постов.
    </p>
    <JournalPostCard
      v-for="post in posts"
      v-else
      :key="post.id"
      :post="post"
      :post-to="postTo(post)"
      :comments-to="commentsTo(post)"
      :record-playback="recordPlayback"
    />
  </JournalFeed>
</template>
