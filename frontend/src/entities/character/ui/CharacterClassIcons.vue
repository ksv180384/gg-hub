<script setup lang="ts">
import { computed } from 'vue';
import type { CharacterGameClass } from '@/shared/api/gamesApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Tooltip } from '@/shared/ui';

const props = defineProps<{
  classes?: CharacterGameClass[];
  descriptionId?: string;
  focusable?: boolean;
}>();

const icons = computed(() => (props.classes ?? []).map(gameClass => ({
  id: gameClass.id,
  name: gameClass.name_ru || gameClass.name,
  src: storageImageUrl(gameClass.image_thumb || gameClass.image),
})));
</script>

<template>
  <span v-if="icons.length" class="inline-flex max-w-full shrink-0 flex-wrap items-center justify-center gap-0.5">
    <Tooltip
      v-for="icon in icons"
      :key="icon.id"
      :content="icon.name"
      class="reading-theme motion-reduce:animate-none"
      open-on-touch
      disable-hoverable-content
    >
      <span
        role="img"
        :aria-label="icon.name"
        :tabindex="focusable ? 0 : -1"
        class="inline-flex cursor-help rounded-sm focus-visible:outline-ring"
      >
        <Avatar
          :src="icon.src"
          :fallback="icon.name.slice(0, 1)"
          alt=""
          aria-hidden="true"
          class="pointer-events-none size-4 pointer-coarse:size-5"
          image-class="object-contain"
          fallback-class="rounded-sm text-[10px] font-semibold text-muted-foreground"
        />
      </span>
    </Tooltip>
  </span>
  <span v-if="descriptionId && icons.length" :id="descriptionId" class="sr-only">
    {{ icons.map(icon => icon.name).join(', ') }}
  </span>
</template>
