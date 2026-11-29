<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Compass } from '@lucide/vue';
import type { SpinWheelServerParams } from '@/shared/lib/spinWheelTypes';
import { useSpinWheel } from '../model/useSpinWheel';
import { drawWheel } from '../lib/drawWheel';

const props = defineProps<{
  options: string[];
  colors: string[];
  weights: number[];
  duration: number;
  remoteSpin: boolean;
  spinDisabled: boolean;
}>();
const emit = defineEmits<{
  result: [value: string | null, index: number | null];
  'spin-request': [duration: number, weights: number[]];
  'spin-start': [];
}>();

const canvas = ref<HTMLCanvasElement | null>(null);
const roundWeights = ref<number[]>();
const removingWeights = ref<number[]>();
const weights = computed(() => {
  const values = roundWeights.value ?? props.weights;
  if (values.length === props.options.length && values.some(weight => weight > 0)) return values;
  return props.options.map(() => 1);
});
const visibleWeights = computed(() => removingWeights.value ?? weights.value);
const { angle, result, resultIndex, resultSeq, isSpinning, spinCountdownSeconds, spin, spinFromServer, settle } =
  useSpinWheel(() => props.options, () => props.duration, () => weights.value);

const size = 840;
function paint() {
  const ctx = canvas.value?.getContext('2d');
  if (ctx) drawWheel(ctx, props.options, props.colors, size, visibleWeights.value);
}
onMounted(paint);
watch([() => props.options, () => props.colors, visibleWeights], paint, { flush: 'post' });

let frame = 0;
let finishRemoval: (() => void) | undefined;
function cancelRemoval() {
  cancelAnimationFrame(frame);
  finishRemoval?.();
  finishRemoval = undefined;
  removingWeights.value = undefined;
}

function animateRemoveSegment(index: number) {
  cancelRemoval();
  const original = [...weights.value];
  if (index < 0 || index >= original.length || original.length <= 1) return Promise.resolve();
  return new Promise<void>(resolve => {
    finishRemoval = resolve;
    const start = performance.now();
    function tick(now: number) {
      const t = Math.min(1, (now - start) / 420);
      const current = [...original];
      current[index] = original[index]! * (1 - t);
      removingWeights.value = current;
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        finishRemoval = undefined;
        resolve();
      }
    }
    frame = requestAnimationFrame(tick);
  });
}

watch(() => props.options, cancelRemoval);
onUnmounted(cancelRemoval);
defineExpose({
  spinFromServer(params: SpinWheelServerParams) {
    cancelRemoval();
    roundWeights.value = params.weights;
    spinFromServer(params);
  },
  clearRoundWeights() {
    roundWeights.value = undefined;
  },
  settle(finalAngle: number, finalWeights?: number[]) {
    cancelRemoval();
    roundWeights.value = finalWeights;
    settle(finalAngle);
  },
  spin,
  animateRemoveSegment,
  isSpinning,
  spinCountdownSeconds,
});

function start() {
  if (props.spinDisabled || isSpinning.value || !props.options.length) return;
  if (props.remoteSpin) emit('spin-request', props.duration, props.weights);
  else spin();
}
watch(isSpinning, active => { if (active) emit('spin-start'); });
watch(resultSeq, () => emit('result', result.value, resultIndex.value));

const hovered = ref('');
function inspect(event: PointerEvent) {
  const bounds = canvas.value?.parentElement?.getBoundingClientRect();
  if (!bounds || isSpinning.value) return;
  const x = (event.clientX - bounds.left) / bounds.width - 0.5;
  const y = (event.clientY - bounds.top) / bounds.height - 0.5;
  const radius = Math.hypot(x, y);
  hovered.value = '';
  if (radius > 0.5 || radius < 0.08) return;
  const degrees = (Math.atan2(y, x) * 180 / Math.PI - angle.value) % 360;
  const values = visibleWeights.value;
  let remaining = ((degrees + 360) % 360) / 360 * values.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < values.length; index++) {
    remaining -= values[index]!;
    if (remaining < 0) {
      hovered.value = props.options[index] ?? '';
      break;
    }
  }
}
</script>

<template>
  <div class="grid min-w-0 justify-items-center gap-5">
    <div class="wheel-frame">
      <div class="wheel-face" @pointermove="inspect" @pointerleave="hovered = ''">
        <canvas
          ref="canvas"
          role="img"
          :aria-label="options.length ? 'Колесо розыгрыша' : 'Колесо без участников'"
          :width="size"
          :height="size"
          :style="{ transform: 'rotate(' + angle + 'deg)' }"
        />
        <span class="wheel-hub" aria-hidden="true"><Compass /></span>
      </div>
      <span class="wheel-pointer" aria-hidden="true" />
      <span v-if="hovered && !isSpinning" role="tooltip" class="pointer-events-none absolute bottom-4 left-1/2 max-w-full -translate-x-1/2 truncate rounded-lg bg-slate-950/90 px-3 py-1 text-xs text-white">
        {{ hovered }}
      </span>
    </div>
    <slot
      name="controls"
      :start="start"
      :spinning="isSpinning"
      :seconds="spinCountdownSeconds"
    />
  </div>
</template>

<style scoped>
.wheel-frame {
  position: relative;
  width: min(100%, 24rem);
  aspect-ratio: 1;
  border-radius: 50%;
  padding: clamp(5px, 1.2%, 8px);
  border: 1px solid color-mix(in srgb, var(--border) 75%, #b9a9bc);
  background: color-mix(in srgb, var(--card) 78%, #b9a9bc);
  box-shadow: 0 6px 18px -10px rgb(50 39 52 / 30%);
}
.wheel-face {
  position: relative;
  height: 100%;
  background: color-mix(in srgb, var(--card) 82%, #b8a9bf);
  border-radius: 50%;
  overflow: hidden;
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.wheel-hub {
  position: absolute;
  inset: 50% auto auto 50%;
  display: grid;
  width: 16%;
  aspect-ratio: 1;
  place-items: center;
  transform: translate(-50%, -50%);
  border: 1px solid #b9adbc;
  border-radius: 50%;
  background: #f8f0eb;
  color: #695870;
  pointer-events: none;
}
.wheel-hub svg {
  width: 52%;
  height: 52%;
  stroke-width: 1.5;
}
.wheel-pointer {
  position: absolute;
  top: -2%;
  left: 50%;
  width: 6.5%;
  aspect-ratio: 1;
  transform: translateX(-50%) rotate(45deg);
  border: 2px solid #f8f0eb;
  border-radius: 55% 55% 12% 55%;
  background: #674c67;
}
</style>
