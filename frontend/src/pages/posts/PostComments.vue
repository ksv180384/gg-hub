<script setup lang="ts">
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { charactersApi } from '@/shared/api/charactersApi';
import { commentsApi } from '@/shared/api/commentsApi';
import { Card } from '@/shared/ui';
import CommentDiscussion from '@/shared/ui/comments/CommentDiscussion.vue';
import type { CommentCharacter, DiscussionData } from '@/shared/ui/comments/types';

const props = defineProps<{
  postId: number;
  guildId?: number;
  gameId?: number | null;
  guildCharacters?: CommentCharacter[];
}>();
const emit = defineEmits<{ count: [count: number] }>();
const route = useRoute();
const auth = useAuthStore();

function storageKey() {
  return props.guildId ? 'guild:comment_character:' + props.guildId : 'global:comment_character';
}

function rememberAuthor(id: number) {
  try {
    localStorage.setItem(storageKey(), String(id));
  } catch {
    // The selected character remains available for the current discussion.
  }
}

async function load(): Promise<DiscussionData> {
  let defaultCharacterId: number | null = null;
  try {
    defaultCharacterId = Number(localStorage.getItem(storageKey())) || null;
  } catch {
    // Use the first available character when storage is unavailable.
  }
  if (props.guildId) {
    return {
      comments: await commentsApi.getGuildPostComments(props.guildId, props.postId),
      myCharacters: props.guildCharacters ?? [],
      defaultCharacterId,
    };
  }
  let authorError: string | undefined;
  const [comments, myCharacters] = await Promise.all([
    commentsApi.getGlobalPostComments(props.postId),
    auth.isAuthenticated
      ? charactersApi.getCharacters(props.gameId ?? undefined).catch(() => {
          authorError = 'Не удалось загрузить персонажей.';
          return [];
        })
      : [],
  ]);
  return { comments, myCharacters, defaultCharacterId, authorError };
}

function create(body: string, characterId: number, parentId?: number) {
  const payload = { body, character_id: characterId, parent_id: parentId };
  return props.guildId
    ? commentsApi.createGuildPostComment(props.guildId, props.postId, payload)
    : commentsApi.createGlobalPostComment(props.postId, payload);
}

function update(id: number, body: string) {
  return props.guildId
    ? commentsApi.updateGuildPostComment(props.guildId, props.postId, id, { body })
    : commentsApi.updateGlobalPostComment(props.postId, id, { body });
}

function remove(id: number) {
  return props.guildId
    ? commentsApi.deleteGuildPostComment(props.guildId, props.postId, id)
    : commentsApi.deleteGlobalPostComment(props.postId, id);
}
</script>

<template>
  <Card id="comments" class="min-w-0 scroll-mt-20 rounded-2xl px-5 py-5 shadow-none sm:px-7">
    <CommentDiscussion
      :key="auth.user?.id ?? 'guest'"
      :load="load"
      :create="create"
      :update="update"
      :remove="remove"
      :hash="route.hash"
      :login-to="auth.isAuthenticated ? undefined : { name: 'login', query: { redirect: route.fullPath } }"
      standalone
      @count="emit('count', $event)"
      @select="rememberAuthor"
    />
  </Card>
</template>
