<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, type RouteLocationRaw } from 'vue-router';
import { ArrowRight, Eye, MessageSquare } from '@lucide/vue';
import type { Post } from '@/shared/api/postsApi';
import { formatPublicationDate } from '@/shared/lib/relativeTime';
import { useVideoPlaybackTracking } from '@/shared/lib/useVideoPlaybackTracking';
import Avatar from '@/shared/ui/avatar/Avatar.vue';
import DeletedGuildMarker from './DeletedGuildMarker.vue';
import PostPreviewContent from './PostPreviewContent.vue';
import { postExcerpt } from './postExcerpt';

const props = defineProps<{
  post: Post;
  dateType?: 'guild' | 'global';
  linkPreview?: boolean;
  postTo?: RouteLocationRaw;
  commentsTo?: RouteLocationRaw;
  recordPlayback?: (post: Post) => Promise<void>;
}>();

const publishedAt = computed(() => {
  const post = props.post;
  const published = props.dateType === 'guild' ? post.published_at_guild : post.published_at_global;
  return published || post.updated_at || post.created_at;
});
const author = computed(() => props.post.author_name || 'Неизвестный персонаж');
const excerpt = computed(() => postExcerpt(props.post));
const content = ref<HTMLElement | null>(null);

const plurals = new Intl.PluralRules('ru');
function commentCountLabel(count: number): string {
  switch (plurals.select(count)) {
    case 'one': return count + ' комментарий';
    case 'few': return count + ' комментария';
    default: return count + ' комментариев';
  }
}

const recordPlayback = props.recordPlayback;
if (recordPlayback) {
  useVideoPlaybackTracking(content, () => recordPlayback(props.post));
}
</script>

<template>
  <article ref="content" class="journal-post">
    <header class="space-y-4">
      <h2 v-if="post.title" class="journal-post-title">
        <RouterLink v-if="postTo" :to="postTo">{{ post.title }}</RouterLink>
        <template v-else>{{ post.title }}</template>
      </h2>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <span class="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
          <Avatar
            class="size-9 rounded-full"
            :src="post.author_avatar_url || undefined"
            :fallback="author.slice(0, 2).toUpperCase()"
            alt=""
          />
          <span class="break-words">{{ author }}</span>
        </span>
        <DeletedGuildMarker
          v-if="post.is_global_as_guild && post.guild_deleted_at"
          :deleted-at="post.guild_deleted_at"
        />
        <template v-if="publishedAt">
          <span aria-hidden="true">·</span>
          <time :datetime="publishedAt">{{ formatPublicationDate(publishedAt) }}</time>
        </template>
      </div>
    </header>

    <slot name="publication" />

    <PostPreviewContent
      v-if="excerpt.content"
      layout="stacked"
      :content="excerpt.content"
      :is-html="excerpt.isHtml"
      :post-to="linkPreview ? postTo : undefined"
    />

    <footer class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
      <slot name="action">
        <RouterLink v-if="postTo" :to="postTo" class="reading-link inline-flex min-h-11 items-center gap-2 font-semibold">
          Читать пост
          <ArrowRight class="size-4" aria-hidden="true" />
        </RouterLink>
      </slot>
      <div class="flex flex-wrap items-center gap-4">
        <span
          v-if="post.views_count != null"
          class="inline-flex items-center gap-1.5 text-muted-foreground"
          :aria-label="'Просмотры: ' + post.views_count"
          title="Просмотры"
        >
          <Eye class="size-4" aria-hidden="true" />
          {{ post.views_count }}
        </span>
        <RouterLink
          v-if="commentsTo && post.comments_count != null"
          :to="commentsTo"
          class="reading-link inline-flex min-h-11 items-center gap-2"
        >
          <MessageSquare class="size-4" aria-hidden="true" />
          {{ commentCountLabel(post.comments_count) }}
        </RouterLink>
        <span v-else-if="post.comments_count != null" class="inline-flex items-center gap-1.5 text-muted-foreground">
          <MessageSquare class="size-4" aria-hidden="true" />
          {{ commentCountLabel(post.comments_count) }}
        </span>
      </div>
    </footer>
  </article>
</template>

<style scoped>
.journal-post {
  display: grid;
  min-width: 0;
  gap: clamp(1rem, 2vw, 1.5rem);
  padding: clamp(1.125rem, 3vw, 2.75rem);
  padding-bottom: clamp(0.75rem, 2vw, 1.75rem);
  border: 1px solid var(--border);
  border-radius: 0.875rem;
  background: var(--card);
}

.journal-post-title {
  font-size: clamp(1.25rem, 1.8vw, 1.625rem);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.025em;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.journal-post-title a:hover {
  text-decoration: underline;
  text-decoration-thickness: 0.05em;
  text-underline-offset: 0.12em;
}
</style>
