import { ref } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore, type ThemePreference } from '@/stores/theme';

export function useThemeSelection() {
  const auth = useAuthStore();
  const theme = useThemeStore();
  const error = ref('');

  async function select(value: ThemePreference) {
    error.value = '';
    if (!auth.isAuthenticated) {
      theme.setPreference(value);
      return;
    }
    if (auth.loading || value === theme.preference) return;

    const previous = theme.preference;
    theme.setAccountPreference(value);
    try {
      await auth.updateProfile({ theme_preference: value });
    } catch {
      theme.setAccountPreference(previous);
      error.value = auth.error || 'Не удалось сохранить тему.';
    }
  }

  return { select, error };
}
