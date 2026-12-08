<script setup lang="ts">
import { computed } from 'vue';
import { Eye, EyeOff, Trash2 } from '@lucide/vue';
import type { ModeratedComment } from '@/shared/api/commentsApi';
import { Avatar, Badge, Button, RelativeTime } from '@/shared/ui';

const props = defineProps<{
  comment: ModeratedComment;
  canHide: boolean;
  canDelete: boolean;
  busy: boolean;
}>();

defineEmits<{
  hide: [];
  unhide: [];
  remove: [];
}>();

const status = computed(() => {
  if (props.comment.is_deleted) {
    return { label: 'Удалён', color: 'bg-destructive' };
  }
  if (props.comment.is_hidden) {
    return { label: 'Скрыт', color: 'bg-amber-500' };
  }
  return { label: 'Опубликован', color: 'bg-emerald-500' };
});

</script>

<template>
  <article class="grid min-w-0 gap-3 p-4 sm:grid-cols-[2.5rem_minmax(0,1fr)] sm:gap-x-4 sm:p-5">
    <Avatar
      class="row-span-3 hidden size-10 rounded-full sm:flex"
      :src="comment.author_avatar_url ?? undefined"
      :fallback="comment.author_name.slice(0, 2).toLocaleUpperCase('ru')"
      alt=""
      aria-hidden="true"
    />
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <h2 class="font-semibold wrap-anywhere">
          <RouterLink
            v-if="comment.user_id != null"
            :to="{ name: 'admin-users-show', params: { id: comment.user_id } }"
            class="rounded-sm underline decoration-muted-foreground/50 underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            {{ comment.author_name }}
          </RouterLink>
          <span v-else>{{ comment.author_name }}</span>
        </h2>
        <div class="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          <span>#{{ comment.id }}</span>
          <RelativeTime :date="comment.created_at" tag="time" />
        </div>
      </div>
      <Badge variant="outline" class="shrink-0 gap-1.5 rounded-full font-medium">
        <span class="size-1.5 rounded-full" :class="status.color" aria-hidden="true" />
        {{ status.label }}
      </Badge>
    </header>

    <div class="min-w-0 space-y-3">
      <p class="whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere">{{ comment.body }}</p>
      <dl
        v-if="comment.hidden_reason || comment.delete_reason"
        class="space-y-2 rounded-md border-l-2 border-border bg-muted/45 px-3 py-2 text-sm"
      >
        <div v-if="comment.hidden_reason">
          <dt class="text-xs font-medium text-muted-foreground">Причина скрытия</dt>
          <dd class="whitespace-pre-wrap wrap-anywhere">{{ comment.hidden_reason }}</dd>
        </div>
        <div v-if="comment.delete_reason">
          <dt class="text-xs font-medium text-muted-foreground">Причина удаления</dt>
          <dd class="whitespace-pre-wrap wrap-anywhere">{{ comment.delete_reason }}</dd>
        </div>
      </dl>
    </div>

    <footer class="flex min-w-0 flex-wrap items-end justify-between gap-x-5 gap-y-2">
      <div class="min-w-0 space-y-1">
        <slot />
      </div>
      <div v-if="!comment.is_deleted && (canHide || canDelete)" class="flex flex-wrap items-center gap-1">
        <Button
          v-if="canHide"
          variant="outline"
          size="sm"
          :disabled="busy"
          @click="comment.is_hidden ? $emit('unhide') : $emit('hide')"
        >
          <Eye v-if="comment.is_hidden" aria-hidden="true" />
          <EyeOff v-else aria-hidden="true" />
          {{ comment.is_hidden ? 'Показать' : 'Скрыть' }}
        </Button>
        <Button
          v-if="canDelete"
          variant="ghost"
          size="sm"
          class="hover:text-destructive"
          :disabled="busy"
          @click="$emit('remove')"
        >
          <Trash2 aria-hidden="true" />
          Удалить
        </Button>
      </div>
    </footer>
  </article>
</template>
