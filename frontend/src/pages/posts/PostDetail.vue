<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, RefreshCw } from '@lucide/vue';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { postsApi, type Post } from '@/shared/api/postsApi';
import type { ApiError } from '@/shared/api/errors';
import { applyPageSeo, getSiteOrigin } from '@/shared/lib/usePageSeo';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useSsrPageDataStore } from '@/stores/ssrPageData';
import GuildPostModeration from './GuildPostModeration.vue';
import PostArticle from './PostArticle.vue';
import PostComments from './PostComments.vue';

const props = defineProps<{ postId: number; guildId?: number }>();
const route = useRoute();
const router = useRouter();
const ssr = useSsrPageDataStore();
const initial = props.guildId === undefined && ssr.globalPost?.id === props.postId ? ssr.globalPost : null;
const post = ref<Post | null>(initial);
const guild = ref<Guild | null>(null);
const commentsCount = ref<number | null>(null);
const loading = ref(!initial);
const error = ref('');
const siteOrigin = getSiteOrigin();
const canModerate = computed(() => guild.value?.my_permission_slugs?.includes('publikovat-post'));
const journal = computed(() => props.guildId === undefined
  ? { name: 'home' }
  : { name: 'guild-show', params: { id: String(props.guildId) } });
const previous = ref('');
const returnLabel = computed(() => {
  if (previous.value && router.resolve(previous.value).path !== router.resolve(journal.value).path) return 'Назад';
  return props.guildId === undefined ? 'В журнал' : 'В журнал гильдии';
});
let cleanupSeo: (() => void) | undefined;
let current = true;

function buildGameOrigin(origin: string, gameSlug?: string | null): string {
  const slug = gameSlug?.trim();
  if (!slug) return origin;

  try {
    const url = new URL(origin);
    const baseDomain = ['gg-hub.local', 'gg-hub.ru'].find(
      (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    );
    if (!baseDomain) return origin;

    const port = url.port ? `:${url.port}` : '';
    return `${url.protocol}//${slug}.${baseDomain}${port}`;
  } catch {
    return origin;
  }
}

function applyPostSeo(item: Post) {
  const privateJournal = props.guildId !== undefined;
  const origin = privateJournal ? siteOrigin : buildGameOrigin(siteOrigin, item.game_slug);
  const canonicalUrl = origin + (privateJournal ? route.path : '/posts/' + item.id);
  if (!privateJournal && canonicalUrl !== window.location.origin + route.path) {
    window.location.replace(canonicalUrl + window.location.search + window.location.hash);
    return;
  }
  const title = item.title?.trim() || (privateJournal ? 'Запись гильдии' : 'Запись');
  const excerpt = (item.preview || item.body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const context = privateJournal
    ? (guild.value?.name ? 'Пост гильдии ' + guild.value.name + '.' : 'Пост гильдии.')
    : (item.game_name ? 'Пост по игре ' + item.game_name + '.' : 'Пост в gg-hub.');
  const description = excerpt.length >= 50 ? excerpt.slice(0, 170).trim() : [excerpt, context].filter(Boolean).join(' ');
  const keywords = [item.title, guild.value?.name, item.game_name, item.author_name, 'gg-hub', 'журнал', 'пост'];
  if (privateJournal) keywords.push('гильдия');
  cleanupSeo?.();
  cleanupSeo = applyPageSeo({
    title: [title, guild.value?.name, 'gg-hub'].filter(Boolean).join(' — '),
    description,
    canonicalUrl,
    ogType: 'article',
    keywords: [...new Set(keywords.filter(Boolean))].join(', '),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: title,
      description,
      mainEntityOfPage: canonicalUrl,
      datePublished: (privateJournal ? item.published_at_guild : item.published_at_global) ?? item.created_at,
      dateModified: item.updated_at,
      author: item.author_name ? { '@type': 'Person', name: item.author_name } : undefined,
    },
  });
}

async function load() {
  error.value = '';
  loading.value = !post.value;
  try {
    let item: Post;
    if (props.guildId !== undefined) {
      const membership = await guildsApi.getGuildForSettings(props.guildId);
      if (!current) return;
      guild.value = membership;
      item = await postsApi.getGuildPost(props.guildId, props.postId);
      if (!current) return;
      if (item.status_guild !== 'published' && !canModerate.value) {
        await router.replace(journal.value);
        return;
      }
    } else {
      item = initial ?? await postsApi.getGlobalPost(props.postId);
    }
    if (!current) return;
    post.value = item;
    applyPostSeo(item);
  } catch (cause) {
    if (!current) return;
    const status = (cause as ApiError).status;
    if (status === 403 || status === 404) {
      await router.replace(journal.value);
      return;
    }
    error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить пост.';
  } finally {
    if (current) loading.value = false;
  }
}

function updatePost(updated: Post) {
  post.value = updated;
  applyPostSeo(updated);
}

onMounted(() => {
  const back = router.options.history.state.back;
  if (typeof back === 'string' && back.startsWith('/') && !back.startsWith('//')) {
    const destination = router.resolve(back);
    if (destination.path !== route.path && destination.name !== 'login') previous.value = back;
  }
  void load();
});
onUnmounted(() => {
  current = false;
  cleanupSeo?.();
});
</script>

<template>
  <component
    :is="guildId === undefined ? 'div' : JournalFeed"
    class="grid min-w-0 gap-5"
  >
    <RouterLink
      :to="previous || journal"
      class="inline-flex min-h-10 items-center gap-2 justify-self-start rounded-md text-sm text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      {{ returnLabel }}
    </RouterLink>

    <Card v-if="loading" role="status" class="grid gap-5 rounded-2xl p-5 shadow-none sm:p-8">
      <span class="sr-only">Загрузка поста…</span>
      <Skeleton class="h-7 w-3/4" />
      <div class="flex items-center gap-2">
        <Skeleton class="size-9 rounded-full" />
        <Skeleton class="h-4 w-28" />
      </div>
      <Skeleton class="h-4 w-full" />
      <Skeleton class="h-4 w-3/4" />
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-3 p-5 shadow-none">
      <p role="alert" class="text-sm">{{ error }}</p>
      <Button variant="outline" @click="load">
        <RefreshCw aria-hidden="true" />
        Повторить
      </Button>
    </Card>
    <template v-else-if="post">
      <PostArticle
        :post="post"
        :guild="guildId !== undefined"
        :comments-count="commentsCount ?? post.comments_count ?? null"
      />
      <GuildPostModeration
        v-if="guildId !== undefined && canModerate"
        :guild-id="guildId"
        :post="post"
        @updated="updatePost"
      />
      <PostComments
        :post-id="post.id"
        :game-id="post.game_id"
        :guild-id="guildId"
        :guild-characters="guild?.my_characters"
        @count="commentsCount = $event"
      />
    </template>
  </component>
</template>
