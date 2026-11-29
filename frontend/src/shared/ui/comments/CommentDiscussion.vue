<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, type RouteLocationRaw } from 'vue-router';
import { MessageSquare } from '@lucide/vue';
import { useAuthStore } from '@/stores/auth';
import { Badge, Button } from '@/shared/ui';
import type { PostComment } from '@/shared/api/commentsApi';
import CommentComposer from './CommentComposer.vue';
import CommentItem from './CommentItem.vue';
import type { CommentCharacter, DiscussionData } from './types';

const props = defineProps<{
  load: () => Promise<DiscussionData>;
  create: (body: string, characterId: number, parentId?: number) => Promise<PostComment>;
  update: (id: number, body: string) => Promise<PostComment>;
  remove: (id: number) => Promise<void>;
  loginTo?: RouteLocationRaw;
  hash?: string;
  standalone?: boolean;
}>();

const emit = defineEmits<{
  select: [id: number];
  count: [count: number];
}>();

const auth = useAuthStore();
const section = ref<HTMLElement | null>(null);
const comments = ref<PostComment[]>([]);
const characters = ref<CommentCharacter[]>([]);
const selectedId = ref<number | null>(null);
const author = computed(() => characters.value.find(character => character.id === selectedId.value));
const loading = ref(true);
const loadError = ref('');
const authorError = ref('');
const loaded = ref(false);
const actionError = ref('');
const sendError = ref('');
const submitting = ref(false);
const composer = ref<InstanceType<typeof CommentComposer> | null>(null);
const replyTo = ref<Pick<PostComment, 'id' | 'author_name'> | null>(null);
const rootDraft = ref('');
const replyDraft = ref('');
const draft = computed({
  get: () => replyTo.value ? replyDraft.value : rootDraft.value,
  set: (text: string) => {
    if (replyTo.value) replyDraft.value = text;
    else rootDraft.value = text;
  },
});

function flatten(items: PostComment[]): PostComment[] {
  return items.flatMap(item => [item, ...flatten(item.children ?? [])]);
}
const messages = computed(() => flatten(comments.value));

let latestLoad = 0;
let localChanges = 0;
async function loadComments(silent = false): Promise<void> {
  const request = ++latestLoad;
  const startingChanges = localChanges;
  if (!silent) loading.value = true;
  try {
    const payload = await props.load();
    if (request !== latestLoad) return;
    if (startingChanges !== localChanges) return loadComments(silent);
    loadError.value = '';
    loaded.value = true;
    authorError.value = payload.authorError ?? '';
    comments.value = payload.comments;
    characters.value = payload.myCharacters.map(character => ({
      ...character,
      name: character.name?.trim() || `Персонаж №${character.id}`,
    }));
    if (!author.value) {
      const preferred = characters.value.find(character => character.id === payload.defaultCharacterId);
      selectedId.value = (preferred ?? characters.value[0])?.id ?? null;
    }
  } catch (cause) {
    if (request === latestLoad) {
      loadError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить комментарии.';
    }
  } finally {
    if (request === latestLoad) loading.value = false;
  }
}

function selectAuthor(id: number) {
  if (!submitting.value && characters.value.some(character => character.id === id)) {
    selectedId.value = id;
    emit('select', id);
    sendError.value = '';
  }
}

function startReply(comment: PostComment) {
  if (submitting.value || !author.value) return;
  if (replyTo.value?.id !== comment.id) replyDraft.value = '';
  replyTo.value = comment;
  sendError.value = '';
  nextTick(() => composer.value?.focus());
}

function cancelReply() {
  replyTo.value = null;
  replyDraft.value = '';
  sendError.value = '';
  nextTick(() => composer.value?.focus());
}

async function submit() {
  const character = author.value;
  const body = draft.value.trim();
  if (!body || !character || submitting.value) return;
  submitting.value = true;
  sendError.value = '';
  const target = replyTo.value;
  try {
    const created = await props.create(body, character.id, target?.id);
    localChanges++;
    draft.value = '';
    replyTo.value = null;
    if (!messages.value.some(comment => comment.id === created.id)) {
      if (target) {
        const parent = messages.value.find(comment => comment.id === (created.parent_id ?? target.id));
        if (parent) parent.children = [...(parent.children ?? []), created];
        else await loadComments(true);
      } else {
        comments.value.push(created);
      }
    }
    await nextTick();
    scrollToMessage(created.id);
  } catch (cause) {
    sendError.value = cause instanceof Error ? cause.message : 'Не удалось отправить комментарий.';
  } finally {
    submitting.value = false;
  }
}

async function onUpdateComment(commentId: number, body: string) {
  actionError.value = '';
  try {
    const updated = await props.update(commentId, body);
    localChanges++;
    const comment = messages.value.find(item => item.id === commentId);
    if (comment) comment.body = updated.body;
    return true;
  } catch (cause) {
    actionError.value = cause instanceof Error ? cause.message : 'Не удалось сохранить комментарий.';
    return false;
  }
}

async function onDeleteComment(commentId: number) {
  actionError.value = '';
  try {
    await props.remove(commentId);
    localChanges++;
    void loadComments(true);
  } catch (cause) {
    actionError.value = cause instanceof Error ? cause.message : 'Не удалось удалить комментарий.';
  }
}

const highlightedId = ref<number | null>(null);
let highlightTimer: ReturnType<typeof setTimeout> | undefined;

function scrollToMessage(id: number) {
  const item = section.value?.querySelector('#comment-' + id);
  if (!item) return;
  item.scrollIntoView({ block: 'nearest' });
  if (props.hash === undefined) return;
  highlightedId.value = id;
  clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => { highlightedId.value = null; }, 2000);
}

watch([() => props.hash, loaded], ([hash, ready]) => {
  if (!ready || !hash) return;
  if (hash === '#comments') {
    section.value?.closest('#comments')?.scrollIntoView({ block: 'start' });
    return;
  }
  const match = /^#comment-(\d+)$/.exec(hash);
  if (match) scrollToMessage(Number(match[1]));
}, { flush: 'post' });

watch([loaded, () => messages.value.length], ([ready, count]) => {
  if (ready) emit('count', count);
});

onMounted(() => loadComments());
onUnmounted(() => {
  latestLoad++;
  clearTimeout(highlightTimer);
});
defineExpose({ refresh: () => loadComments(true) });
</script>

<template>
  <section ref="section" aria-label="Комментарии" class="grid gap-4" :class="!standalone && 'border-t pt-4'">
    <header class="flex items-center gap-2.5">
      <MessageSquare class="size-5 text-muted-foreground" aria-hidden="true" />
      <component :is="standalone ? 'h2' : 'h3'" class="text-lg font-semibold tracking-tight">Комментарии</component>
      <Badge v-if="messages.length" variant="outline" class="rounded-full px-2 text-muted-foreground tabular-nums">
        {{ messages.length }}
      </Badge>
    </header>
    <CommentComposer
      v-if="author"
      ref="composer"
      v-model="draft"
      :characters="characters"
      :character="author"
      :reply-to="replyTo?.author_name ?? null"
      :busy="submitting"
      :error="sendError"
      :standalone="standalone"
      @select="selectAuthor"
      @cancel-reply="cancelReply"
      @submit="submit"
    />
    <div v-else-if="authorError" class="flex flex-wrap items-center gap-3 text-sm">
      <p role="alert" class="text-destructive">{{ authorError }}</p>
      <Button variant="outline" size="sm" @click="loadComments()">Повторить</Button>
    </div>
    <p v-else-if="loginTo" class="text-sm text-muted-foreground">
      <RouterLink :to="loginTo" class="reading-link">Войдите</RouterLink>, чтобы оставить комментарий.
    </p>
    <p v-else-if="!loading && !loadError" class="text-sm text-muted-foreground">
      Нет доступных персонажей для отправки комментария.
    </p>

    <div v-if="loadError" class="flex flex-wrap items-center gap-3 text-sm">
      <p role="alert" class="text-destructive">{{ loadError }}</p>
      <Button variant="outline" size="sm" @click="loadComments()">Повторить</Button>
    </div>
    <p v-if="actionError" role="alert" class="text-sm text-destructive">{{ actionError }}</p>
    <ul v-if="comments.length" aria-label="Сообщения" class="min-w-0">
      <li v-for="comment in comments" :key="comment.id">
        <CommentItem
          :comment="comment"
          :can-reply="!!author && !submitting"
          :current-user-id="auth.user?.id ?? null"
          :highlight-comment-id="highlightedId"
          :save="onUpdateComment"
          :remove="onDeleteComment"
          @reply="startReply"
        />
      </li>
    </ul>
    <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Загрузка комментариев…</p>
    <p v-else-if="!loadError" class="text-sm text-muted-foreground">Пока нет комментариев.</p>
  </section>
</template>
