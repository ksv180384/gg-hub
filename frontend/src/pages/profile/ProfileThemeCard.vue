<script setup lang="ts">
import { Check, Palette } from '@lucide/vue';
import type { ThemePreference } from '@/shared/lib/themePreference';
import { useThemeSelection } from '@/shared/lib/useThemeSelection';
import { Button, Card } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

const auth = useAuthStore();
const theme = useThemeStore();
const { select, error } = useThemeSelection();
const options: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Системная' },
];

</script>

<template>
  <Card role="group" aria-labelledby="profile-theme" class="grid min-w-0 gap-4 rounded-2xl p-4 shadow-none sm:p-6">
    <h2 id="profile-theme" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <Palette class="size-5 text-muted-foreground" aria-hidden="true" />
      Тема оформления
    </h2>
    <div class="grid grid-cols-3 gap-2">
      <Button
        v-for="option in options"
        :key="option.value"
        variant="outline"
        :aria-pressed="theme.preference === option.value"
        :disabled="auth.loading"
        class="grid h-auto min-w-0 grid-cols-1 justify-items-stretch gap-2 rounded-xl p-1.5 pb-2 text-xs"
        :class="{ 'border-foreground bg-muted/50': theme.preference === option.value }"
        @click="select(option.value)"
      >
        <span class="theme-sample" :data-theme="option.value" aria-hidden="true">
          <span
            v-if="theme.preference === option.value"
            class="absolute right-1 bottom-1 z-10 grid size-4 place-items-center rounded-full bg-foreground text-background [&_svg]:size-3"
          >
            <Check />
          </span>
        </span>
        {{ option.label }}
      </Button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <p v-else class="text-xs leading-relaxed text-muted-foreground">
      Выбор сохраняется сразу и действует на всех устройствах после входа.
    </p>
  </Card>
</template>

<style scoped>
.theme-sample {
  --surface: #f6f5f3;
  --detail: #d7d5d1;
  position: relative;
  display: block;
  height: 2.75rem;
  overflow: hidden;
  border: 1px solid var(--detail);
  border-radius: 0.4rem;
  background: var(--surface);
}

.theme-sample[data-theme='dark'] {
  --surface: #202123;
  --detail: #494a4d;
}

.theme-sample[data-theme='system'] {
  background: linear-gradient(90deg, #f6f5f3 50%, #202123 50%);
  --detail: #898886;
}

.theme-sample::before {
  position: absolute;
  inset: 0 0 auto;
  height: 24%;
  border-bottom: 1px solid var(--detail);
  content: '';
}

.theme-sample::after {
  position: absolute;
  inset: 24% auto 0 0;
  width: 25%;
  border-right: 1px solid var(--detail);
  background: color-mix(in srgb, var(--detail) 30%, transparent);
  content: '';
}
</style>
