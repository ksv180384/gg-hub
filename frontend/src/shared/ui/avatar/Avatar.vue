<script setup lang="ts">
import { AvatarRoot, AvatarImage, AvatarFallback } from 'radix-vue';
import { cn } from '@/shared/lib/utils';

interface Props {
  class?: string;
  src?: string;
  alt?: string;
  fallback?: string;
  imageClass?: string;
  fallbackClass?: string;
}

const props = withDefaults(defineProps<Props>(), {
  fallback: '??',
});
</script>

<template>
  <AvatarRoot
    :key="props.src ? 'image' : 'fallback'"
    :class="cn(
      'relative flex h-20 w-20 shrink-0 overflow-hidden rounded-sm',
      props.class
    )"
  >
    <AvatarImage
      v-if="props.src"
      :src="props.src"
      :alt="props.alt ?? ''"
      :class="cn('aspect-square h-full w-full object-cover', props.imageClass)"
    />
    <AvatarFallback
      :class="cn('flex h-full w-full items-center justify-center rounded-full bg-muted text-sm font-medium', props.fallbackClass)"
    >
      {{ props.fallback }}
    </AvatarFallback>
  </AvatarRoot>
</template>
