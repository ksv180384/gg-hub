<script setup lang="ts">
import ImagePreviewDialog from '@/shared/ui/lightbox-image/ImagePreviewDialog.vue';
import { ref } from 'vue';
import { cn } from '@/shared/lib/utils';

interface Props {
  src: string;
  alt: string;
  title?: string | null;
  /** Класс кнопки-обёртки превью */
  buttonClass?: string;
  /** Класс изображения превью */
  imgClass?: string;
  /** Класс модального изображения */
  lightboxImgClass?: string;
}

const props = withDefaults(defineProps<Props>(), {
  title: null,
  buttonClass: '',
  imgClass: '',
  lightboxImgClass: '',
});

const open = ref(false);

function close() {
  open.value = false;
}


</script>

<template>
  <button
    type="button"
    :title="props.title || undefined"
    :aria-label="props.title || 'Увеличить изображение'"
    :class="cn('cursor-pointer', props.buttonClass)"
    @click="open = true"
  >
    <img
      :src="props.src"
      :alt="props.alt"
      loading="lazy"
      decoding="async"
      :class="cn(props.imgClass)"
    >
  </button>

  <ImagePreviewDialog
    :src="open ? props.src : null"
    :alt="props.alt"
    :title="props.title"
    :image-class="props.lightboxImgClass"
    @close="close"
   />
</template>
