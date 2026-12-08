<script setup lang="ts" generic="T extends ModeratedComment">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { ArrowDownWideNarrow, ChevronLeft, ChevronRight, MessageSquare, RotateCcw, Search } from '@lucide/vue';
import type { AdminCommentFilters, AdminCommentPage, AdminCommentStatus, ModeratedComment } from '@/shared/api/commentsApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { toastError } from '@/shared/lib/toast';
import { Button, Card, Input, Label, Spinner } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import CommentModerationDialog from './CommentModerationDialog.vue';
import CommentModerationRow from './CommentModerationRow.vue';

const props = defineProps<{
  title: string;
  description?: string;
  contextId?: number;
  invalidContext?: boolean;
  loadPage: (filters: AdminCommentFilters) => Promise<AdminCommentPage<T>>;
  hideComment: (id: number, reason: string) => Promise<unknown>;
  showComment: (id: number) => Promise<unknown>;
  deleteComment: (id: number, reason: string) => Promise<unknown>;
}>();

const emit = defineEmits<{ reset: [] }>();
defineSlots<{
  filter(): unknown;
  context(props: { comment: T }): unknown;
}>();

const auth = useAuthStore();
const canHide = computed(() => auth.hasPermission('skryvat-kommentarii'));
const canDelete = computed(() => auth.hasPermission('udaliat-kommentarii'));

const statuses = [
  { value: 'all', label: 'Все' },
  { value: 'visible', label: 'Опубликованные' },
  { value: 'hidden', label: 'Скрытые' },
  { value: 'deleted', label: 'Удалённые' },
] as const;
const status = ref<AdminCommentStatus | 'all'>('all');
const draft = ref('');
const search = ref('');
const filtered = computed(() => Boolean(draft.value.trim() || props.contextId || props.invalidContext || status.value !== 'all'));

const page = ref(1);
const result = shallowRef<AdminCommentPage<T> | null>(null);
const loading = ref(true);
const error = ref('');
const notice = ref('');
const showing = ref(false);
const resultHeading = ref<HTMLElement | null>(null);
const dialog = shallowRef<{ comment: T; action: 'hide' | 'delete' } | null>(null);
let requestId = 0;

async function loadComments(target: number, keepList = false): Promise<void> {
  const request = ++requestId;
  page.value = target;
  loading.value = !props.invalidContext;
  error.value = '';
  if (!keepList) result.value = null;
  if (props.invalidContext) return;

  try {
    const response = await props.loadPage({
      page: target,
      per_page: 20,
      status: status.value === 'all' ? undefined : status.value,
      search: search.value,
    });
    if (request !== requestId) return;
    if (target > response.meta.last_page) {
      await loadComments(response.meta.last_page);
      return;
    }
    result.value = response;
  } catch (cause) {
    if (request !== requestId) return;
    result.value = null;
    error.value = getErrorMessage(cause, { fallback: 'Не удалось загрузить комментарии' });
  } finally {
    if (request === requestId) loading.value = false;
  }
}

watch(draft, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    search.value = value.trim();
  }, 250);
  onCleanup(() => clearTimeout(timer));
});

watch([status, search, () => props.contextId, () => props.invalidContext], () => {
  notice.value = '';
  void loadComments(1);
});
onMounted(() => loadComments(1));

function clearFilters() {
  draft.value = '';
  search.value = '';
  emit('reset');
  status.value = 'all';
}

function changePage(target: number) {
  notice.value = '';
  void loadComments(target);
  resultHeading.value?.scrollIntoView({ block: 'start' });
}

async function refreshAfterAction(message: string) {
  dialog.value = null;
  notice.value = message;
  await loadComments(page.value, true);
}

async function unhide(comment: T) {
  if (showing.value || !canHide.value) return;
  showing.value = true;
  notice.value = '';
  try {
    await props.showComment(comment.id);
    await refreshAfterAction('Комментарий снова виден в обсуждении');
  } catch (cause) {
    toastError(getErrorMessage(cause, { fallback: 'Не удалось показать комментарий' }));
  } finally {
    showing.value = false;
  }
}
</script>

<template>
  <div class="container mx-auto max-w-5xl space-y-5 py-5 sm:space-y-6 sm:px-4 sm:py-8">
    <header class="space-y-1">
      <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">{{ title }}</h1>
      <p v-if="description" class="text-sm text-muted-foreground">{{ description }}</p>
    </header>

    <Card class="rounded-2xl shadow-none">
      <div class="grid gap-3 p-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-4 sm:p-5">
        <div class="min-w-0 space-y-1.5">
          <Label for="comment-search">Поиск комментариев</Label>
          <div class="relative">
            <Search class="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="comment-search"
              v-model="draft"
              type="search"
              placeholder="По тексту или автору"
              maxlength="255"
              class="h-10 pl-9"
            />
          </div>
        </div>
        <slot name="filter" />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 sm:px-4">
        <div role="group" aria-label="Статус комментария" class="flex flex-wrap gap-1">
          <Button
            v-for="item in statuses"
            :key="item.value"
            size="sm"
            class="px-2 sm:px-3"
            :variant="status === item.value ? 'outlinePrimary' : 'ghost'"
            :aria-pressed="status === item.value"
            @click="status = item.value"
          >
            {{ item.label }}
          </Button>
        </div>
        <Button v-if="filtered" size="sm" variant="ghost" @click="clearFilters">
          <RotateCcw aria-hidden="true" />
          Сбросить фильтры
        </Button>
      </div>
    </Card>

    <section v-if="!invalidContext" aria-label="Список комментариев" class="space-y-3">
      <div ref="resultHeading" class="flex scroll-mt-20 flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-semibold" aria-live="polite">
          {{ result ? `Найдено: ${result.meta.total}` : 'Комментарии' }}
        </p>
        <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <ArrowDownWideNarrow class="size-4" aria-hidden="true" />
          Сначала новые
        </span>
      </div>
      <p v-if="notice" role="status" class="text-sm font-medium">{{ notice }}</p>
      <Card class="rounded-2xl shadow-none" :aria-busy="loading">
        <div v-if="loading && !result" role="status" class="flex items-center justify-center gap-2 p-8 text-sm">
          <Spinner class="size-4" />
          Загрузка комментариев…
        </div>
        <div v-else-if="error" class="grid justify-items-center gap-3 p-8 text-center">
          <p role="alert" class="text-sm text-destructive">{{ error }}</p>
          <Button size="sm" variant="outline" @click="loadComments(page)">Повторить загрузку</Button>
        </div>
        <div v-else-if="!result?.data.length" class="grid justify-items-center gap-3 px-4 py-10 text-center">
          <MessageSquare class="size-6 text-muted-foreground" aria-hidden="true" />
          <p class="font-medium">{{ filtered ? 'По вашим фильтрам ничего не найдено' : 'Комментариев пока нет' }}</p>
          <Button v-if="filtered" size="sm" variant="outline" @click="clearFilters">Показать все комментарии</Button>
        </div>
        <ul v-else class="divide-y">
          <li v-for="comment in result.data" :key="comment.id">
            <CommentModerationRow
              :comment="comment"
              :can-hide="canHide"
              :can-delete="canDelete"
              :busy="loading || showing"
              @hide="dialog = { comment, action: 'hide' }"
              @remove="dialog = { comment, action: 'delete' }"
              @unhide="unhide(comment)"
            >
              <slot name="context" :comment="comment" />
            </CommentModerationRow>
          </li>
        </ul>
      </Card>
      <nav
        v-if="result && result.meta.last_page > 1"
        aria-label="Страницы комментариев"
        class="flex flex-wrap items-center justify-between gap-2"
      >
        <Button variant="outline" size="sm" :disabled="page <= 1 || loading" @click="changePage(page - 1)">
          <ChevronLeft aria-hidden="true" />
          Назад
        </Button>
        <span class="text-xs text-muted-foreground">Страница {{ page }} из {{ result.meta.last_page }}</span>
        <Button variant="outline" size="sm" :disabled="page >= result.meta.last_page || loading" @click="changePage(page + 1)">
          Далее
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>
    </section>

    <CommentModerationDialog
      v-if="dialog"
      :comment="dialog.comment"
      :action="dialog.action"
      :save="dialog.action === 'hide' ? hideComment : deleteComment"
      @close="dialog = null"
      @saved="refreshAfterAction"
    />
  </div>
</template>
