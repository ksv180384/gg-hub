<script setup lang="ts">
import { ref, useTemplateRef, watch } from 'vue';
import { campfireArtwork, createCampfireRenderer } from './campfireRenderer';

const props = defineProps<{
  artwork: HTMLImageElement | null;
}>();

const surface = useTemplateRef<HTMLCanvasElement>('surface');
const emberBed = useTemplateRef<HTMLImageElement>('emberBed');
const ready = ref(false);

function mount(canvas: HTMLCanvasElement, bed: HTMLImageElement, image: HTMLImageElement) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let renderer: ReturnType<typeof createCampfireRenderer> = null;
  let visible = false;
  let unavailable = false;
  let frame = 0;
  let previousFrame = 0;
  let seconds = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    previousFrame = 0;
    ready.value = false;
  }

  function animate(now: number) {
    if (!renderer) return;
    if (now - previousFrame >= 1000 / 30 - 1) {
      seconds += previousFrame ? Math.min((now - previousFrame) / 1000, 0.1) : 0;
      renderer.draw(seconds);
      previousFrame = now;
      ready.value = true;
    }
    frame = requestAnimationFrame(animate);
  }

  function refresh() {
    if (!visible || document.hidden || motion.matches || unavailable || !image.complete || !image.naturalWidth) {
      stop();
      return;
    }
    try {
      renderer ??= createCampfireRenderer(canvas);
      if (!renderer) {
        unavailable = true;
        stop();
        return;
      }

      const { embers } = campfireArtwork(image);
      if (bed.getAttribute('src') !== embers.src) {
        stop();
        bed.style.left = `${100 * embers.x / image.naturalWidth}%`;
        bed.style.top = `${100 * embers.y / image.naturalHeight}%`;
        bed.src = embers.src;
        return;
      }
      if (!bed.complete || !bed.naturalWidth) {
        stop();
        return;
      }
      bed.style.width = `${100 * bed.naturalWidth / image.naturalWidth}%`;
      if (!renderer.resize(image, bed)) {
        unavailable = true;
        stop();
        return;
      }
      if (!frame) frame = requestAnimationFrame(animate);
    } catch {
      // The painting is also the fallback for unavailable GPU or image resources.
      unavailable = true;
      stop();
    }
  }

  function lost(event: Event) {
    event.preventDefault();
    renderer = null;
    unavailable = true;
    stop();
  }

  function restored() {
    unavailable = false;
    refresh();
  }

  const viewport = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    refresh();
  });
  const size = new ResizeObserver(refresh);
  viewport.observe(image);
  size.observe(image);
  image.addEventListener('load', refresh);
  bed.addEventListener('load', refresh);
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  return () => {
    stop();
    viewport.disconnect();
    size.disconnect();
    image.removeEventListener('load', refresh);
    bed.removeEventListener('load', refresh);
    motion.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
    renderer?.dispose();
  };
}

watch(
  [surface, emberBed, () => props.artwork],
  ([canvas, bed, image], _, onCleanup) => {
    if (canvas && bed && image) onCleanup(mount(canvas, bed, image));
  },
  { flush: 'post' },
);
</script>

<template>
  <img
    v-if="artwork"
    v-show="ready"
    ref="emberBed"
    alt=""
    class="campfire-embers"
  >
  <canvas
    v-show="ready"
    ref="surface"
    aria-hidden="true"
    class="campfire"
  ></canvas>
</template>

<style scoped>
.campfire,
.campfire-embers {
  position: absolute;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .campfire,
  .campfire-embers {
    visibility: hidden;
  }
}
</style>
