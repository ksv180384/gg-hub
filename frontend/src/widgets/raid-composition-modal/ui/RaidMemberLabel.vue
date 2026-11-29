<script setup lang="ts">
import type { CharacterGameClass } from '@/shared/api/gamesApi';
import CharacterClassIcons from '@/entities/character/ui/CharacterClassIcons.vue';

defineProps<{
  name: string;
  classes?: CharacterGameClass[];
  descriptionId?: string;
  truncateName?: boolean;
  focusableIcons?: boolean;
}>();
</script>

<template>
  <span
    class="flex min-w-0 items-center gap-x-1 gap-y-0.5"
    :class="{ 'flex-wrap': !truncateName || (classes?.length ?? 0) > 2 }"
  >
    <span
      class="max-w-full"
      :class="truncateName ? 'truncate' : 'wrap-anywhere'"
      :title="truncateName ? name : undefined"
    >
      {{ name }}
    </span>
    <CharacterClassIcons :classes="classes" :description-id="descriptionId" :focusable="focusableIcons" />
  </span>
</template>
