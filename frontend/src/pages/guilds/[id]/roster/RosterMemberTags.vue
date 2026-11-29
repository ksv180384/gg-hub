<script setup lang="ts">
import { computed } from 'vue';
import { Flag, Hash, UserRound } from '@lucide/vue';
import type { GuildRosterMember } from '@/shared/api/guildsApi';
import { isRosterCommonTag, rosterTagDisplayRows, sliceRosterTagRowsForDisplay } from '@/shared/lib/rosterTagDisplay';
import { Badge } from '@/shared/ui';

const props = defineProps<{
  member: Pick<GuildRosterMember, 'tags' | 'personal_tags'>;
  showAll?: boolean;
}>();

const origins = {
  common: { icon: Hash, label: 'Общий тег' },
  guild: { icon: Flag, label: 'Тег гильдии' },
  personal: { icon: UserRound, label: 'Личный тег' },
};

const tags = computed(() => {
  const rows = rosterTagDisplayRows(props.member);
  const { visible, moreCount } = props.showAll
    ? { visible: rows, moreCount: 0 }
    : sliceRosterTagRowsForDisplay(rows);
  const items = visible.map(({ tag, source }) => {
    const origin = source === 'guild' ? 'guild' : isRosterCommonTag(tag) ? 'common' : 'personal';
    return { tag, source, ...origins[origin] };
  });
  return { items, moreCount };
});
</script>

<template>
  <ul
    v-if="tags.items.length"
    aria-label="Теги персонажа"
    class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1"
  >
    <li v-for="item in tags.items" :key="item.tag.id" class="flex min-w-0 max-w-full">
      <Badge
        variant="secondary"
        :title="item.label"
        class="min-w-0 max-w-full items-start gap-1.5 rounded-xl border-0 bg-muted/65 px-2.5 py-1 text-xs leading-4 font-normal text-muted-foreground"
      >
        <component :is="item.icon" aria-hidden="true" class="mt-0.5 size-3 shrink-0" />
        <span class="sr-only">{{ item.label }} — </span>
        <span class="min-w-0 wrap-anywhere">{{ item.tag.name }}</span>
        <slot name="action" :tag="item.tag" :source="item.source" />
      </Badge>
    </li>
    <li v-if="tags.moreCount" class="px-1 text-xs text-muted-foreground tabular-nums">
      <span class="sr-only">Ещё тегов </span>
      <span :title="'Ещё тегов: ' + tags.moreCount">+{{ tags.moreCount }}</span>
    </li>
  </ul>
</template>
