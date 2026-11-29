<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button, Input } from '@/shared/ui';
import type {
  UserColorTheme,
  WheelEntry,
} from '@/features/guild-roulette';

const props = defineProps<{
  entries: WheelEntry[];
  colors: string[];
  options: string[];
  showCoefficients?: boolean;
  weights?: number[];
  canEditCoefficients?: boolean;
  canEditWheelEntries: boolean;
  coefficientDraft?: (entry: WheelEntry) => string;
  coefficientError?: (entry: WheelEntry) => string;
  setCoefficientDraft?: (entry: WheelEntry, value: string) => void;
  applyCoefficient?: (entry: WheelEntry) => void;
  resetCoefficient?: (entry: WheelEntry) => void;
  resolveCanRemove?: (entry: WheelEntry) => boolean;
  resolveUserColor?: (entry: WheelEntry) => UserColorTheme | null;
}>();

defineEmits<{
  (e: 'remove-guild', characterId: number): void;
  (e: 'remove-external', id: string): void;
}>();

function entryStyle(entry: WheelEntry, index: number) {
  return {
    '--sector-color': props.colors[index],
    borderColor: props.resolveUserColor?.(entry)?.border,
  };
}

function canRemoveEntry(entry: WheelEntry): boolean {
  if (props.canEditWheelEntries) return true;
  if (props.resolveCanRemove) return props.resolveCanRemove(entry);
  return false;
}

function formatCoefficient(index: number): string {
  const raw = props.weights?.[index];
  const value = Number(raw);
  const coefficient = Number.isFinite(value) && value >= 0 ? value : 1;
  return coefficient.toLocaleString('ru-RU', {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(coefficient) ? 0 : 1,
  });
}

function blurEventTarget(ev: Event) {
  (ev.target as HTMLInputElement | null)?.blur();
}

function getCoefficientDraft(entry: WheelEntry, index: number): string {
  return props.coefficientDraft?.(entry) ?? formatCoefficient(index);
}

function getCoefficientError(entry: WheelEntry): string {
  return props.coefficientError?.(entry) ?? '';
}
</script>

<template>
  <div v-if="entries.length > 0" class="space-y-2 text-sm">
    <h3 class="font-semibold">На колесе · {{ entries.length }}</h3>
    <ul class="max-h-64 space-y-1 overflow-y-auto">
      <li
        v-for="(entry, idx) in entries"
        :key="entry.kind === 'guild' ? `g-${entry.character_id}` : `x-${entry.id}`"
        class="wheel-entry rounded-lg border border-border/60 px-3 py-2 text-sm"
        :style="entryStyle(entry, idx)"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="flex min-w-0 items-center gap-2">
            <span
              :title="options[idx]"
              :class="
                entry.kind === 'external' && !resolveUserColor?.(entry)
                  ? 'truncate rounded-sm bg-amber-500/10 px-1 text-amber-900 dark:bg-amber-400/[0.12] dark:text-amber-200'
                  : 'truncate'
              "
            >
              {{ options[idx] }}
            </span>
            <span
              v-if="showCoefficients && canEditCoefficients"
              class="inline-flex shrink-0 items-center gap-0.5"
            >
              <Input
                type="number"
                :aria-label="'Коэффициент ДКП: ' + options[idx]"
                min="0"
                max="999"
                step="0.1"
                inputmode="decimal"
                class="h-8 w-14 px-1 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                :model-value="getCoefficientDraft(entry, idx)"
                @update:model-value="setCoefficientDraft?.(entry, $event)"
                @blur="applyCoefficient?.(entry)"
                @keydown.enter.prevent="blurEventTarget"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="size-7 text-muted-foreground"
                title="Сбросить коэффициент"
                aria-label="Сбросить коэффициент"
                @click="resetCoefficient?.(entry)"
              >
                <X aria-hidden="true" />
              </Button>
            </span>
            <span
              v-else-if="showCoefficients"
              class="shrink-0 rounded-full border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary"
              :title="`Коэффициент: ${formatCoefficient(idx)}`"
            >
              x{{ formatCoefficient(idx) }}
            </span>
          </span>
          <Button
            v-if="canRemoveEntry(entry)"
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 shrink-0 rounded-md bg-background/80 px-2 text-muted-foreground hover:bg-background hover:text-destructive"
            :aria-label="'Убрать с колеса: ' + options[idx]"
            @click="
              entry.kind === 'guild'
                ? $emit('remove-guild', entry.character_id)
                : $emit('remove-external', entry.id)
            "
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <p
          v-if="showCoefficients && getCoefficientError(entry)"
          class="mt-1 text-xs text-destructive"
        >
          {{ getCoefficientError(entry) }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.wheel-entry {
  background-image: linear-gradient(
    to left,
    color-mix(in srgb, var(--sector-color) 76%, transparent),
    color-mix(in srgb, var(--sector-color) 24%, transparent) 36%,
    transparent 88%
  );
}
</style>
