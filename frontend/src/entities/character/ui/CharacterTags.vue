<script setup lang="ts">
import { computed } from 'vue';
import { Badge } from '@/shared/ui';
import type { Tag } from '@/shared/api/tagsApi';
import {
  rosterTagBadgeClass,
  sliceRosterTagRowsForDisplay,
  sortRosterTagRows,
} from '@/shared/lib/rosterTagDisplay';

const props = defineProps<{
  tags: Tag[];
  showAll?: boolean;
}>();

const display = computed(() => {
  const rows = sortRosterTagRows(props.tags.map(tag => ({
    tag,
    source: tag.used_by_guild_id != null ? 'guild' : 'personal',
  })));
  return props.showAll ? { visible: rows, moreCount: 0 } : sliceRosterTagRowsForDisplay(rows);
});
</script>

<template>
  <div aria-label="Теги персонажа" class="flex min-w-0 flex-wrap items-center gap-1.5">
    <Badge
      v-for="row in display.visible"
      :key="row.tag.id"
      variant="outline"
      :class="[rosterTagBadgeClass(row.source, row.tag), 'min-h-6 max-w-full px-2 text-xs font-normal wrap-anywhere']"
    >
      {{ row.tag.name }}
    </Badge>
    <span
      v-if="display.moreCount"
      class="text-xs text-muted-foreground"
      :title="`Ещё ${display.moreCount} тегов`"
    >
      +{{ display.moreCount }}
    </span>
  </div>
</template>
