<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Eye, MessageSquare } from '@lucide/vue';
import type { Post } from '@/shared/api/postsApi';
import { postHeading } from '@/seo/publicPageSeo';
import { formatPublicationDate, formatDateTimeFull } from '@/shared/lib/relativeTime';
import { Avatar } from '@/shared/ui';
import ImagePreviewDialog from '@/shared/ui/lightbox-image/ImagePreviewDialog.vue';
import DeletedGuildMarker from '@/shared/ui/post/DeletedGuildMarker.vue';

const props = defineProps<{ post: Post; guild: boolean; commentsCount: number | null }>();
const route = useRoute();
const publishedAt = computed(() => {
  const post = props.post;
  return (props.guild ? post.published_at_guild : post.published_at_global) || post.updated_at || post.created_at;
});
const author = computed(() => props.post.author_name || 'Неизвестный персонаж');
const image = ref<HTMLImageElement | null>(null);

function openImage(event: MouseEvent) {
  if (event.target instanceof HTMLImageElement && !event.target.closest('a')) {
    image.value = event.target;
  }
}
</script>

<template>
  <article class="post-article">
    <header class="grid gap-4">
      <h1 class="text-2xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-3xl">
        {{ postHeading(post) }}
      </h1>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <span class="inline-flex min-w-0 items-center gap-2 font-semibold text-foreground">
          <Avatar
            class="size-9 rounded-full"
            :src="post.author_avatar_url || undefined"
            :fallback="author.slice(0, 2).toUpperCase()"
            aria-hidden="true"
          />
          <span class="wrap-anywhere">{{ author }}</span>
        </span>
        <DeletedGuildMarker
          v-if="post.is_global_as_guild && post.guild_deleted_at"
          :deleted-at="post.guild_deleted_at"
        />
        <template v-if="publishedAt">
          <span aria-hidden="true">·</span>
          <time :datetime="publishedAt" :title="formatDateTimeFull(publishedAt)">
            {{ formatPublicationDate(publishedAt) }}
          </time>
        </template>
      </div>
    </header>

    <div
      v-if="post.body?.trim().startsWith('<')"
      class="post-body"
      @click="openImage"
      v-html="post.body"
    />
    <p v-else-if="post.body" class="post-body whitespace-pre-wrap">{{ post.body }}</p>

    <footer
      v-if="post.views_count != null || commentsCount != null"
      class="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-sm text-muted-foreground"
    >
      <span
        v-if="post.views_count != null"
        class="inline-flex items-center gap-1.5"
        :aria-label="'Просмотры: ' + post.views_count"
        title="Просмотры"
      >
        <Eye class="size-4" aria-hidden="true" />
        {{ post.views_count }}
      </span>
      <RouterLink
        v-if="commentsCount != null"
        :to="{ path: route.path, query: route.query, hash: '#comments' }"
        class="reading-link inline-flex min-h-9 items-center gap-2"
        :aria-label="'Комментарии: ' + commentsCount"
      >
        <MessageSquare class="size-4" aria-hidden="true" />
        {{ commentsCount }}
      </RouterLink>
    </footer>
    <ImagePreviewDialog
      :src="image?.src ?? null"
      :alt="image?.alt || 'Изображение в полном размере'"
      @close="image = null"
    />
  </article>
</template>

<style scoped>
.post-article {
  display: grid;
  min-width: 0;
  gap: clamp(1.25rem, 3vw, 2rem);
  padding: clamp(1.125rem, 3vw, 2.75rem);
  border: 1px solid var(--border);
  border-radius: 1rem;
  background: var(--card);
}

.post-body {
  display: flow-root;
  min-width: 0;
  font-size: clamp(1rem, 1.45vw, 1.2rem);
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.post-body :deep(p + p),
.post-body :deep(ul),
.post-body :deep(ol),
.post-body :deep(blockquote) {
  margin-block-start: 0.85em;
}

.post-body :deep(:is(h1, h2, h3, h4)) {
  margin-block: 1em 0.4em;
  font-size: 1.2em;
  line-height: 1.35;
  font-weight: 650;
}

.post-body :deep(:first-child) {
  margin-block-start: 0;
}

.post-body :deep(a) {
  color: var(--foreground);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.post-body :deep(ul),
.post-body :deep(ol) {
  padding-inline-start: 1.5em;
}

.post-body :deep(ul) {
  list-style: disc;
}

.post-body :deep(ol) {
  list-style: decimal;
}

.post-body :deep(blockquote) {
  padding-inline-start: 1em;
  border-inline-start: 2px solid var(--border);
  color: var(--muted-foreground);
}

.post-body :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 0.6rem;
  cursor: zoom-in;
}

.post-body :deep(iframe),
.post-body :deep(video) {
  max-width: 100%;
  border-radius: 0.6rem;
}

.post-body :deep([data-video-embed]) {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
}

.post-body :deep([data-video-embed] iframe) {
  display: block;
  width: 100%;
  height: 100%;
}

.post-body :deep(iframe:not([data-video-embed] iframe)) {
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
}

.post-body :deep(pre) {
  max-width: 100%;
  overflow-x: auto;
}
</style>
