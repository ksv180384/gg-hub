<script setup lang="ts">
import { ref } from 'vue';
import { ArrowUpRight, FileText } from '@lucide/vue';
import { commentsApi, type AdminCommentFilters, type AdminPostCommentItem } from '@/shared/api/commentsApi';
import type { AdminPostSuggestItem } from '@/shared/api/postsApi';
import CommentModerationList from './CommentModerationList.vue';
import CommentPostFilter from './CommentPostFilter.vue';

const post = ref<AdminPostSuggestItem | null>(null);

function loadPage(filters: AdminCommentFilters) {
  return commentsApi.getAdminComments({ ...filters, post_id: post.value?.id });
}

function discussionLink({ guild_id, post_id }: AdminPostCommentItem) {
  return guild_id == null
    ? { name: 'global-post-show', params: { postId: post_id }, hash: '#comments' }
    : { name: 'guild-post-show', params: { id: guild_id, postId: post_id }, hash: '#comments' };
}
</script>

<template>
  <CommentModerationList
    title="Комментарии к постам"
    :context-id="post?.id"
    :load-page="loadPage"
    :hide-comment="commentsApi.hideAdminComment"
    :show-comment="commentsApi.unhideAdminComment"
    :delete-comment="commentsApi.deleteAdminComment"
    @reset="post = null"
  >
    <template #filter>
      <CommentPostFilter v-model="post" />
    </template>
    <template #context="{ comment }">
      <RouterLink
        :to="{ name: 'admin-post-show', params: { id: comment.post_id } }"
        class="flex items-start gap-1.5 text-sm font-medium hover:text-primary hover:underline"
      >
        <FileText class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="wrap-anywhere">{{ comment.post_title || `Пост #${comment.post_id}` }}</span>
      </RouterLink>
      <div class="flex flex-wrap items-center gap-x-2 pl-[1.375rem] text-xs text-muted-foreground">
        <span class="wrap-anywhere">{{ comment.guild_name || 'Общий журнал' }}</span>
        <RouterLink :to="discussionLink(comment)" class="inline-flex items-center gap-0.5 hover:text-primary hover:underline">
          К обсуждению
          <ArrowUpRight class="size-3" aria-hidden="true" />
        </RouterLink>
      </div>
    </template>
  </CommentModerationList>
</template>
