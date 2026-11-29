<script setup lang="ts">
import { Monitor, Moon, Sun } from '@lucide/vue';
import { useThemeSelection } from '@/shared/lib/useThemeSelection';
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore, type ThemePreference } from '@/stores/theme';

const theme = useThemeStore();
const auth = useAuthStore();
const { select, error } = useThemeSelection();
const options = [
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'system', label: 'Системная', icon: Monitor },
] as const;

function choose(event: Event, value: ThemePreference) {
  if (auth.isAuthenticated) event.preventDefault();
  void select(value);
}
</script>

<template>
  <DropdownMenuLabel class="px-2.5 pt-1.5 text-xs font-medium text-muted-foreground">
    Тема оформления
  </DropdownMenuLabel>
  <DropdownMenuGroup aria-label="Тема оформления" class="mx-1 mb-1 grid grid-cols-3 gap-1 rounded-xl bg-muted/65 p-1">
    <DropdownMenuItem
      v-for="option in options"
      :key="option.value"
      :aria-label="option.label + ' тема'"
      :aria-current="theme.preference === option.value ? 'true' : undefined"
      :disabled="auth.isAuthenticated && auth.loading"
      class="min-h-11 cursor-pointer flex-col justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs text-muted-foreground aria-current:bg-card aria-current:font-semibold aria-current:text-foreground aria-current:shadow-sm focus-visible:ring-2 focus-visible:ring-ring"
      @select="choose($event, option.value)"
    >
      <component :is="option.icon" class="size-4" aria-hidden="true" />
      {{ option.label }}
    </DropdownMenuItem>
  </DropdownMenuGroup>
  <p v-if="error" role="alert" class="px-3 py-2 text-xs text-destructive">{{ error }}</p>
</template>
