<script setup lang="ts">
import { computed } from 'vue';
import { ArrowLeftRight, CalendarDays, Gavel, PackageCheck, PackageOpen, Pencil } from '@lucide/vue';
import { DateGroupedList } from '@/shared/ui';
import { formatLedgerDescription, formatLedgerSourceLabel } from '@/features/guild-dkp';
import type { GuildDkpLedgerEntry, GuildDkpLedgerSource } from '@/shared/api/guildDkpApi';

const props = defineProps<{ entries: GuildDkpLedgerEntry[] }>();

const icons = {
  event: CalendarDays,
  historical_event: CalendarDays,
  historical_event_correction: CalendarDays,
  auction: Gavel,
  bank_grant: PackageOpen,
  bank_grant_revoke: PackageCheck,
  shadow_transfer: ArrowLeftRight,
  manual: Pencil,
} satisfies Record<GuildDkpLedgerSource, typeof Pencil>;

const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const points = new Intl.NumberFormat('ru-RU');
const changes = new Intl.NumberFormat('ru-RU', { signDisplay: 'exceptZero' });

interface LedgerRow {
  entry: GuildDkpLedgerEntry;
  title: string;
  source: string;
  time: string;
}

const days = computed(() => {
  const groups = new Map<string, LedgerRow[]>();
  for (const entry of props.entries) {
    const date = new Date(entry.occurred_at);
    const hasDate = Boolean(entry.occurred_at) && Number.isFinite(date.getTime());
    const day = hasDate ? dayFormat.format(date) : 'Дата не указана';
    const rows = groups.get(day) ?? [];
    rows.push({
      entry,
      title: formatLedgerDescription(entry),
      source: formatLedgerSourceLabel(entry.source),
      time: hasDate ? timeFormat.format(date) : '',
    });
    groups.set(day, rows);
  }
  return groups;
});
</script>

<template>
  <DateGroupedList v-slot="{ label, rows }" :groups="days">
    <ul :aria-label="label" class="divide-y">
      <li v-for="{ entry, title, source, time } in rows" :key="entry.id" class="ledger-row">
        <span class="grid size-9 place-items-center rounded-xl bg-muted/65 text-muted-foreground">
          <component :is="icons[entry.source]" class="size-4" aria-hidden="true" />
        </span>
        <div class="grid min-w-0 content-start gap-1.5">
          <p class="text-base leading-snug font-semibold wrap-anywhere">{{ title }}</p>
          <p v-if="entry.reason?.trim() && entry.reason.trim() !== title" class="text-sm whitespace-pre-line wrap-anywhere">
            {{ entry.reason }}
          </p>
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs leading-relaxed text-muted-foreground">
            <time v-if="time" :datetime="entry.occurred_at" class="tabular-nums">{{ time }}</time>
            <span v-if="source !== title" class="wrap-anywhere">{{ source }}</span>
          </div>
        </div>
        <div
          v-if="entry.user?.name || entry.character?.name || entry.actor_user?.name"
          class="ledger-people min-w-0 text-xs text-muted-foreground"
        >
          <p v-if="entry.user?.name || entry.character?.name" class="wrap-anywhere">
            Участник <span class="text-sm font-medium text-foreground">{{ entry.user?.name || entry.character?.name }}</span>
          </p>
          <p v-if="entry.actor_user?.name" class="wrap-anywhere">Инициатор {{ entry.actor_user.name }}</p>
        </div>
        <div class="ledger-amount tabular-nums">
          <p
            class="font-semibold"
            :class="{
              'text-emerald-800 dark:text-emerald-300': entry.amount > 0,
              'text-rose-800 dark:text-rose-300': entry.amount < 0,
            }"
          >
            {{ changes.format(entry.amount) }} ДКП
          </p>
          <p v-if="entry.balance_after != null" class="text-xs text-muted-foreground">
            Баланс<span class="sr-only"> после операции</span> {{ points.format(entry.balance_after) }}
          </p>
        </div>
      </li>
    </ul>
  </DateGroupedList>
</template>

<style scoped>
.ledger-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.5rem 0.75rem;
  padding: 1rem;
}

.ledger-people,
.ledger-amount {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.75rem;
}

@container (min-width: 40rem) {
  .ledger-row {
    grid-template-columns: auto minmax(0, 1.6fr) minmax(0, 1fr) minmax(6rem, auto);
    gap: 1rem;
    padding-inline: 1.5rem;
  }

  .ledger-people {
    grid-column: 3;
    display: grid;
    gap: 0.25rem;
  }

  .ledger-amount {
    grid-column: 4;
    display: grid;
    justify-items: end;
  }
}
</style>
