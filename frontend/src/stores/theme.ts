import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  isThemePreference,
  type ThemePreference,
} from '@/shared/lib/themePreference';

export type { ThemePreference } from '@/shared/lib/themePreference';

const STORAGE_KEY = 'gg-theme';
const PREPAINT_STORAGE_KEY = 'gg-theme-prepaint';
const root = typeof document !== 'undefined' ? document.documentElement : null;

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyTheme(isDark: boolean) {
  if (!root) return;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
}

function storedPreference(key: string): ThemePreference | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(key);
    return isThemePreference(value) ? value : null;
  } catch {
    return null;
  }
}

function storePreference(key: string, value: ThemePreference) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the theme in memory when browser storage is unavailable.
  }
}

function cachePrepaintPreference(value: ThemePreference) {
  storePreference(PREPAINT_STORAGE_KEY, value);
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const hostname = window.location.hostname;
  const sharedDomain = ['gg-hub.ru', 'gg-hub.local']
    .find((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  const cookieParts = [
    `${PREPAINT_STORAGE_KEY}=${value}`,
    'Path=/',
    'Max-Age=31536000',
    'SameSite=Lax',
  ];
  if (sharedDomain) {
    cookieParts.push(`Domain=.${sharedDomain}`);
  }
  try {
    document.cookie = cookieParts.join('; ');
  } catch {
    // Browsers can also block first-party cookies.
  }
}

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>('system');
  const isDark = ref(getSystemDark());
  let systemListenerRegistered = false;

  function updateEffective() {
    isDark.value = preference.value === 'system'
      ? getSystemDark()
      : preference.value === 'dark';
    cachePrepaintPreference(preference.value);
    applyTheme(isDark.value);
  }

  function setPreference(value: ThemePreference) {
    preference.value = value;
    storePreference(STORAGE_KEY, value);
    updateEffective();
  }

  function setAccountPreference(value: ThemePreference) {
    preference.value = value;
    storePreference(STORAGE_KEY, value);
    updateEffective();
  }

  function restoreGuestPreference() {
    preference.value = storedPreference(STORAGE_KEY) ?? 'system';
    updateEffective();
  }

  function init(accountPreference?: ThemePreference) {
    if (accountPreference) {
      preference.value = accountPreference;
    } else {
      preference.value = storedPreference(PREPAINT_STORAGE_KEY) ?? storedPreference(STORAGE_KEY) ?? 'system';
    }
    updateEffective();

    if (typeof window !== 'undefined' && window.matchMedia && !systemListenerRegistered) {
      systemListenerRegistered = true;
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (preference.value === 'system') {
          updateEffective();
        }
      });
    }
  }

  return {
    preference,
    isDark,
    setPreference,
    setAccountPreference,
    restoreGuestPreference,
    init,
    updateEffective,
  };
});
