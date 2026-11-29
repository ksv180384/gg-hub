<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { Avatar, Button } from '@/shared/ui';
import { ChevronDown, ChevronRight, Pencil, Reply, Trash2 } from '@lucide/vue';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import { formatRelativeTime } from '@/shared/lib/relativeTime';
import type { PostComment } from '@/shared/api/commentsApi';

const props = defineProps<{
  comment: PostComment;
  canReply: boolean;
  currentUserId: number | null;
  depth?: number;
  highlightCommentId?: number | null;
  save: (id: number, body: string) => Promise<boolean>;
  remove: (id: number) => Promise<void>;
}>();

const emit = defineEmits<{ reply: [comment: PostComment] }>();

const isOwn = computed(() => props.currentUserId != null && props.comment.user_id === props.currentUserId);

const isEditing = ref(false);
const editBody = ref('');
const editSubmitting = ref(false);
const deleteDialogOpen = ref(false);
const deleteSubmitting = ref(false);

const editTextareaRef = ref<HTMLTextAreaElement | null>(null);

const isHidden = computed(() => props.comment.is_hidden === true);

const isDeletedStub = computed(() => props.comment.is_deleted === true);

function startEdit() {
  editBody.value = props.comment.body ?? '';
  isEditing.value = true;
  nextTick(() => {
    editTextareaRef.value?.focus();
    autoResizeTextarea(editTextareaRef.value);
  });
}

function cancelEdit() {
  isEditing.value = false;
}

async function saveEdit() {
  const trimmed = editBody.value.trim();
  if (trimmed === (props.comment.body ?? '') || !trimmed) {
    cancelEdit();
    return;
  }
  editSubmitting.value = true;
  try {
    if (await props.save(props.comment.id, trimmed)) cancelEdit();
  } finally {
    editSubmitting.value = false;
  }
}

function openDeleteDialog() {
  deleteDialogOpen.value = true;
}

async function confirmDelete() {
  if (deleteSubmitting.value) return;
  deleteSubmitting.value = true;
  try {
    await props.remove(props.comment.id);
    deleteDialogOpen.value = false;
  } finally {
    deleteSubmitting.value = false;
  }
}

const depth = computed(() => props.depth ?? props.comment.depth);
const hasChildren = computed(() => (props.comment.children?.length ?? 0) > 0);
const childrenCollapsed = ref(false);

function toggleChildren() {
  childrenCollapsed.value = !childrenCollapsed.value;
}

const isHighlighted = computed(() => props.highlightCommentId === props.comment.id);

const avatarFallback = computed(() =>
  (props.comment.author_name || '??').trim().slice(0, 2).toUpperCase()
);

function autoResizeTextarea(el: EventTarget | null) {
  const ta = el as HTMLTextAreaElement | null;
  if (!ta) return;
  ta.style.height = '0';
  ta.style.height = `${Math.min(ta.scrollHeight, 150)}px`;
}

</script>

<style scoped>
.comment-item--highlight {
  animation: comment-highlight 2s ease-out;
}

.discussion-thread {
  --avatar-radius: 1rem;
  --reply-padding: 0.5rem;
  --reply-indent: clamp(1.75rem, 4vw, 2.75rem);
}

.discussion-reply {
  padding-block: var(--reply-padding);
}

.thread-stem {
  flex: 1;
  align-self: flex-start;
  margin-inline-start: var(--avatar-radius);
  border-inline-start: 1px solid var(--border);
}

.reply-branch {
  position: relative;
  padding-inline-start: var(--reply-indent);
}

.reply-branch::before,
.reply-branch:not(:last-child)::after {
  content: '';
  position: absolute;
  pointer-events: none;
  inset-block-start: 0;
  inset-inline-start: var(--avatar-radius);
  border-inline-start: 1px solid var(--border);
}

.reply-branch::before {
  height: calc(var(--reply-padding) + var(--avatar-radius));
  width: calc(var(--reply-indent) - var(--avatar-radius));
  border-block-end: 1px solid var(--border);
  border-end-start-radius: 0.5rem;
}

.reply-branch:not(:last-child)::after {
  inset-block-end: 0;
}

@keyframes comment-highlight {
  0% { background-color: rgb(34 197 94 / 0.22); }
  50% { background-color: rgb(34 197 94 / 0.08); }
  100% { background-color: transparent; }
}
</style>

<template>
  <div
    :id="`comment-${comment.id}`"
    class="comment-item discussion-thread scroll-mt-20 py-4"
    :class="{ 'discussion-reply': depth > 0, 'comment-item--highlight': isHighlighted }"
  >
    <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <div class="relative col-start-1 row-start-1 flex flex-col items-center gap-1">
        <Avatar
          class="size-8 rounded-full border"
          :src="comment.author_avatar_url ?? undefined"
          :alt="comment.author_name"
          :fallback="avatarFallback"
        />
        <button
          v-if="hasChildren"
          type="button"
          class="flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          :title="childrenCollapsed ? 'Развернуть ответы' : 'Свернуть ответы'"
          :aria-label="childrenCollapsed ? 'Развернуть ответы' : 'Свернуть ответы'"
          :aria-expanded="!childrenCollapsed"
          @click="toggleChildren"
        >
          <component :is="childrenCollapsed ? ChevronRight : ChevronDown" class="size-4" aria-hidden="true" />
        </button>
        <span v-if="hasChildren && !childrenCollapsed" class="thread-stem" aria-hidden="true" />
      </div>
      <div class="col-start-2 row-start-1 min-w-0">
        <div class="flex flex-wrap items-baseline gap-2">
          <span class="text-sm font-semibold wrap-anywhere text-foreground">
            {{ comment.author_name }}
          </span>
          <span
            v-if="comment.replied_to_author_name"
            class="text-xs text-muted-foreground"
          >
            Ответ для {{ comment.replied_to_author_name }}
          </span>
          <span class="text-xs text-muted-foreground">
            {{ formatRelativeTime(comment.created_at) }}
          </span>
        </div>
        <template v-if="isEditing">
          <textarea
            ref="editTextareaRef"
            v-model="editBody"
            class="mt-1 flex min-h-[2.5rem] w-full resize-none overflow-hidden rounded-md border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            rows="1"
            aria-label="Текст комментария"
            @input="autoResizeTextarea($event.target)"
          />
          <div class="mt-2 flex gap-2">
            <Button size="sm" :disabled="editSubmitting" @click="saveEdit">
              {{ editSubmitting ? 'Сохранение…' : 'Сохранить' }}
            </Button>
            <Button variant="outline" size="sm" :disabled="editSubmitting" @click="cancelEdit">
              Отмена
            </Button>
          </div>
        </template>
        <template v-else>
          <p v-if="isHidden" class="mt-1 text-sm italic text-muted-foreground">
            Комментарий скрыт
          </p>
          <p v-else-if="isDeletedStub" class="mt-1 text-sm italic text-muted-foreground">
            Комментарий удален
          </p>
          <p
            v-else
            class="mt-1 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
          >
            {{ comment.body }}
          </p>
          <div v-if="!isHidden && !isDeletedStub && (canReply || isOwn)" class="mt-1 flex flex-wrap items-center gap-1">
            <Button
              v-if="canReply"
              variant="link"
              size="sm"
              class="h-auto min-h-8 shrink-0 gap-1.5 p-0 text-xs text-muted-foreground hover:text-foreground"
              @click="emit('reply', comment)"
            >
              <Reply class="size-3.5" aria-hidden="true" />
              Ответить
            </Button>
            <Button
              v-if="isOwn"
              variant="ghost"
              size="icon"
              class="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
              title="Редактировать"
              @click="startEdit"
            >
              <Pencil class="size-3" aria-hidden="true" />
            </Button>
            <Button
              v-if="isOwn"
              variant="ghost"
              size="icon"
              class="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
              title="Удалить"
              @click="openDeleteDialog"
            >
              <Trash2 class="size-3" aria-hidden="true" />
            </Button>
          </div>
        </template>

      </div>
      <div
        v-if="hasChildren"
        :inert="childrenCollapsed"
        :aria-hidden="childrenCollapsed"
        class="col-span-2 row-start-2 grid transition-[grid-template-rows] duration-200 ease-in-out motion-reduce:transition-none"
        :class="childrenCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'"
      >
        <ul class="min-h-0 overflow-hidden">
          <li v-for="child in comment.children" :key="child.id" class="reply-branch">
            <CommentItem
              :comment="child"
              :can-reply="canReply"
              :current-user-id="currentUserId"
              :highlight-comment-id="highlightCommentId"
              :depth="depth + 1"
              :save="save"
              :remove="remove"
              @reply="emit('reply', $event)"
            />
          </li>
        </ul>
      </div>
    </div>

    <ConfirmDialog
      :open="deleteDialogOpen"
      title="Удалить комментарий"
      confirm-label="Удалить"
      confirm-variant="destructive"
      :loading="deleteSubmitting"
      @confirm="confirmDelete"
      @update:open="(v) => { deleteDialogOpen = v; }"
    >
      <template #description>
        <p>Вы уверены, что хотите удалить этот комментарий? Отменить действие будет нельзя.</p>
      </template>
    </ConfirmDialog>
  </div>
</template>
