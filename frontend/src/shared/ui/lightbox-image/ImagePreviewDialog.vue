<script setup lang="ts">
import { X } from '@lucide/vue';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';

defineProps<{
  src: string | null;
  alt: string;
  title?: string | null;
  imageClass?: string;
}>();

const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <ResponsiveModal
    :open="!!src"
    size="wide"
    :title="title || 'Просмотр изображения'"
    :aria-describedby="undefined"
    class="bg-neutral-950 text-white"
    @click.self="emit('close')"
    @update:open="emit('close')"
  >
    <button
      type="button"
      aria-label="Закрыть"
      class="absolute right-3 top-3 z-10 rounded-full bg-black/65 p-2 text-white hover:bg-black"
      @click="emit('close')"
    >
      <X class="size-5" />
    </button>
    <img
      v-if="src"
      :src="src"
      :alt="alt"
      :class="imageClass"
      class="mx-auto max-h-[78dvh] max-w-full select-none object-contain"
    />
  </ResponsiveModal>
</template>
