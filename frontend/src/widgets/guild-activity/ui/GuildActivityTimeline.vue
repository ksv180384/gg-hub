<script setup lang="ts">
import { computed } from 'vue';
import {
  BookOpen,
  CalendarDays,
  CircleDot,
  Flag,
  Gavel,
  History,
  Package,
  ShieldCheck,
  UserRound,
  Users,
} from '@lucide/vue';
import { guildActivityCategoryLabel } from '@/features/guild-activity/model/useGuildActivityLog';
import type { GuildActivityCategory, GuildActivityLog } from '@/shared/api/guildActivityApi';
import { DateGroupedList } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{ entries: GuildActivityLog[] }>();
const auth = useAuthStore();

const icons = {
  auction: Gavel,
  roulette: CircleDot,
  storage: Package,
  members: Users,
  access: ShieldCheck,
  guild: Flag,
  journal: BookOpen,
  events: CalendarDays,
  raids: Users,
} satisfies Record<GuildActivityCategory, typeof History>;

const days = computed(() => {
  const timeZone = auth.user?.timezone || undefined;
  const dayFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone });
  const timeFormat = new Intl.DateTimeFormat('ru-RU', { timeStyle: 'short', timeZone });
  const groups = new Map<string, { entry: GuildActivityLog; time: string }[]>();

  for (const entry of props.entries) {
    const date = new Date(entry.created_at);
    const hasDate = Boolean(entry.created_at) && Number.isFinite(date.getTime());
    const day = hasDate ? dayFormat.format(date) : 'Дата не указана';
    const rows = groups.get(day) ?? [];
    rows.push({ entry, time: hasDate ? timeFormat.format(date) : '' });
    groups.set(day, rows);
  }
  return groups;
});
</script>

<template>
  <DateGroupedList v-slot="{ rows }" :groups="days">
    <ul class="divide-y divide-border/65">
      <li
        v-for="{ entry, time } in rows"
        :key="entry.id"
        class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-4 sm:px-6"
      >
        <span
          aria-hidden="true"
          class="grid size-9 place-items-center rounded-xl border border-border/65 bg-muted/50 text-muted-foreground"
        >
          <component :is="icons[entry.category] ?? History" class="size-4" />
        </span>
        <div class="grid min-w-0 gap-1.5">
          <p class="text-sm leading-snug font-semibold whitespace-pre-line wrap-anywhere sm:text-base">
            {{ entry.description }}
          </p>
          <p
            v-if="entry.action === 'member.joined' && entry.metadata?.invited_by_character_name"
            class="text-sm wrap-anywhere"
          >
            Пригласил персонаж «{{ entry.metadata.invited_by_character_name }}».
          </p>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            <span class="rounded-md bg-muted px-2 py-1 font-medium">{{ guildActivityCategoryLabel(entry.category) }}</span>
            <span class="inline-flex min-w-0 items-center gap-1.5">
              <UserRound aria-hidden="true" class="size-3.5 shrink-0" />
              <span class="wrap-anywhere">{{ entry.actor?.name || 'Система' }}</span>
            </span>
          </div>
        </div>
        <time v-if="time" :datetime="entry.created_at" class="pt-0.5 text-xs text-muted-foreground tabular-nums">
          {{ time }}
        </time>
      </li>
    </ul>
  </DateGroupedList>
</template>
