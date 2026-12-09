<script setup lang="ts">
import { ArrowUpRight, Trash2 } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import type { NotificationItem } from '@/shared/api/notificationsApi';
import { Button, Card, RelativeTime, Spinner } from '@/shared/ui';

defineProps<{
  item: NotificationItem;
  timezone?: string | null;
  expanded: boolean;
  selecting: boolean;
  selected: boolean;
  deleting: boolean;
}>();
const emit = defineEmits<{
  expand: [];
  read: [];
  select: [];
  remove: [];
  navigate: [];
}>();

function linkText(link: string) {
  if (link.startsWith('/claim-character/')) return 'Открыть запрос привязки';
  if (link.includes('/posts')) return 'Перейти к посту';
  if (link.includes('/applications')) return 'Перейти к заявке';
  return 'Перейти';
}

function followLink() {
  emit('read');
  emit('navigate');
}
</script>

<template>
  <Card
    class="min-w-0 rounded-2xl p-3 shadow-none sm:p-4"
    :class="{ 'border-foreground/55': selecting && selected }"
    @pointerenter="!selecting && $event.pointerType === 'mouse' && emit('read')"
  >
    <div class="flex items-start gap-1">
      <component
        :is="selecting ? 'label' : 'button'"
        :type="selecting ? undefined : 'button'"
        :aria-expanded="selecting ? undefined : expanded"
        class="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md text-left focus-visible:outline-ring"
        @click="!selecting && emit('expand')"
      >
        <input
          v-if="selecting"
          type="checkbox"
          :checked="selected"
          :aria-label="'Выбрать оповещение ' + item.id"
          class="mt-1 size-4 shrink-0 accent-foreground"
          @change="emit('select')"
        />
        <span class="min-w-0 flex-1">
          <span class="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span v-if="!item.read_at" class="rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground">Новое</span>
            <RelativeTime v-if="item.created_at" :date="item.created_at" :timezone="timezone ?? undefined" tag="time" />
          </span>
          <span
            class="text-sm leading-relaxed whitespace-pre-line wrap-anywhere"
            :class="[expanded ? 'block' : 'line-clamp-2', !item.read_at && 'font-medium']"
          >
            {{ item.message }}
          </span>
        </span>
      </component>
      <Button
        v-if="!selecting"
        variant="ghost"
        size="icon"
        aria-label="Удалить оповещение"
        title="Удалить оповещение"
        class="size-11 shrink-0 rounded-xl hover:bg-destructive/10 hover:text-destructive"
        :disabled="deleting"
        @click="emit('remove')"
      >
        <Spinner v-if="deleting" class="size-4" />
        <Trash2 v-else aria-hidden="true" />
      </Button>
    </div>
    <div
      v-if="item.game || item.guild || (item.link && !selecting)"
      class="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-2 text-xs"
    >
      <span class="text-muted-foreground wrap-anywhere">
        {{ [item.guild?.name, item.game?.name].filter(Boolean).join(' · ') }}
      </span>
      <RouterLink
        v-if="item.link && !selecting"
        :to="item.link"
        class="reading-link inline-flex min-h-9 items-center gap-1.5 font-medium"
        @click="followLink"
      >
        {{ linkText(item.link) }}
        <ArrowUpRight class="size-3.5" aria-hidden="true" />
      </RouterLink>
    </div>
  </Card>
</template>
