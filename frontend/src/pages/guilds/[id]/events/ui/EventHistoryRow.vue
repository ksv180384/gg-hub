<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { CalendarDays, Clock3, Ellipsis, Images, Pencil, Trash2, Users } from '@lucide/vue';
import type { EventHistoryItem } from '@/shared/api/eventHistoryApi';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui';

const props = defineProps<{
  event: EventHistoryItem;
  dateFormat: Intl.DateTimeFormat;
  canEdit: boolean;
  canDelete: boolean;
}>();
const emit = defineEmits<{ delete: [event: EventHistoryItem] }>();
const params = computed(() => ({ id: props.event.guild_id, eventHistoryId: props.event.id }));
const date = computed(() => {
  const value = Date.parse(props.event.occurred_at ?? '');
  if (!Number.isFinite(value)) return null;
  const parts = Object.fromEntries(props.dateFormat.formatToParts(value).map(part => [part.type, part.value]));
  return { day: parts.day, weekday: parts.weekday, time: parts.hour + ':' + parts.minute, full: props.dateFormat.format(value) };
});
const plural = new Intl.PluralRules('ru');
const attendance = computed(() => {
  const count = props.event.participants?.length ?? 0;
  const form = plural.select(count);
  return count + ' ' + (form === 'one' ? 'участник' : form === 'few' ? 'участника' : 'участников');
});
</script>

<template>
  <li class="flex min-w-0 items-start gap-1 px-3 py-4 transition-colors hover:bg-muted/20 sm:items-center sm:gap-3 sm:px-5">
    <RouterLink
      :to="{ name: 'guild-events-show', params }"
      :aria-label="event.title"
      class="group flex min-w-0 flex-1 items-start gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-ring sm:items-center sm:gap-4"
    >
      <span aria-hidden="true" class="grid size-11 shrink-0 place-content-center rounded-xl border bg-muted/30 text-center sm:size-14">
        <template v-if="date">
          <span class="text-lg leading-none font-semibold tabular-nums sm:text-xl">{{ date.day }}</span>
          <span class="mt-1 text-[10px] leading-none font-medium text-muted-foreground uppercase">{{ date.weekday }}</span>
        </template>
        <CalendarDays v-else class="size-5 text-muted-foreground" />
      </span>
      <div class="grid min-w-0 flex-1 gap-1.5">
        <h3 class="text-base leading-tight font-semibold wrap-anywhere group-hover:underline">{{ event.title }}</h3>
        <p v-if="event.description" class="line-clamp-2 text-sm leading-snug text-muted-foreground wrap-anywhere">
          {{ event.description }}
        </p>
        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground sm:gap-x-4">
          <time v-if="date" :datetime="event.occurred_at!" :title="date.full" class="inline-flex items-center gap-1.5 tabular-nums">
            <Clock3 class="size-3.5" aria-hidden="true" />
            <span class="sr-only">{{ date.full }}</span>
            <span aria-hidden="true">{{ date.time }}</span>
          </time>
          <span class="inline-flex items-center gap-1.5">
            <Users class="size-3.5" aria-hidden="true" />
            {{ attendance }}
          </span>
          <span v-if="event.screenshots?.length" class="inline-flex items-center gap-1.5">
            <Images class="size-3.5" aria-hidden="true" />
            <span class="sr-only">Скриншотов</span>
            {{ event.screenshots.length }}
          </span>
        </div>
      </div>
      <img
        v-if="event.screenshots?.[0]?.url"
        :src="event.screenshots[0].url"
        alt=""
        width="96"
        height="64"
        loading="lazy"
        referrerpolicy="no-referrer"
        class="hidden h-16 w-24 shrink-0 rounded-lg border object-cover sm:block"
      />
    </RouterLink>
    <DropdownMenu v-if="canEdit || canDelete">
      <DropdownMenuTrigger as-child>
        <Button
          size="icon"
          variant="ghost"
          class="size-9 shrink-0 rounded-lg"
          :aria-label="'Действия с событием «' + event.title + '»'"
          title="Действия с событием"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="reading-theme min-w-44">
        <DropdownMenuItem v-if="canEdit" as-child>
          <RouterLink :to="{ name: 'guild-events-edit', params }" class="gap-2">
            <Pencil class="size-4" aria-hidden="true" />
            Редактировать
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuItem v-if="canDelete" class="gap-2 text-destructive" @select="emit('delete', event)">
          <Trash2 class="size-4" aria-hidden="true" />
          Удалить
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </li>
</template>
