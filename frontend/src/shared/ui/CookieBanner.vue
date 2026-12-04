<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { recordCookieChoiceClick } from '@/shared/api/landingApi';
import Button from '@/shared/ui/button/Button.vue';
import {
  applyCookieChoice,
  readCookieChoice,
  saveCookieChoice,
  type CookieChoice,
} from '@/shared/lib/cookiePreferences';

const choice = ref<CookieChoice | null>(null);
const editing = ref(false);
const storageBlocked = ref(false);
const heading = ref<HTMLElement>();
let trigger: HTMLElement | null = null;

function syncChoice() {
  choice.value = storageBlocked.value ? 'necessary' : readCookieChoice();
  applyCookieChoice(choice.value);
}

function openFromHash() {
  if (window.location.hash !== '#cookie-settings') return;
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  editing.value = true;
  void nextTick(() => heading.value?.focus());
}

function selectChoice(value: CookieChoice) {
  void recordCookieChoiceClick(value).catch(() => {});
  const saved = saveCookieChoice(value);
  storageBlocked.value = !saved;
  choice.value = saved ? value : 'necessary';
  editing.value = !saved && value === 'analytics';
  if (!editing.value && window.location.hash === '#cookie-settings') {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    trigger?.focus();
  }
  applyCookieChoice(choice.value);
}

onMounted(() => {
  syncChoice();
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
  window.addEventListener('pageshow', syncChoice);
  window.addEventListener('focus', syncChoice);
  window.cookieStore?.addEventListener('change', syncChoice);
});

onUnmounted(() => {
  window.removeEventListener('hashchange', openFromHash);
  window.removeEventListener('pageshow', syncChoice);
  window.removeEventListener('focus', syncChoice);
  window.cookieStore?.removeEventListener('change', syncChoice);
});
</script>

<template>
  <aside
    v-if="!choice || editing"
    id="cookie-settings"
    aria-labelledby="cookie-heading"
    class="cookie-banner fixed z-50 rounded-lg border border-border bg-background p-4 text-foreground shadow-xl sm:p-5"
  >
    <h2 id="cookie-heading" ref="heading" tabindex="-1" class="text-base font-semibold">
      Настройки cookies
    </h2>
    <p class="mt-2 text-sm leading-relaxed">
      Технические cookies нужны для входа, защиты аккаунта и сохранения настроек.
      С вашего разрешения мы также используем cookies Яндекс Метрики для статистики посещений.
      <a href="/legal/privacy.html#cookies" target="_blank" rel="noopener" class="underline underline-offset-2">
        Подробнее о cookies
      </a>
    </p>
    <p v-if="storageBlocked" role="status" class="mt-2 text-sm">
      Браузер не сохранил выбор. Аналитика отключена.
    </p>
    <p v-else-if="editing && choice" class="mt-2 text-sm">
      {{ choice === 'analytics' ? 'Сейчас аналитика разрешена.' : 'Сейчас включены только необходимые cookies.' }}
    </p>
    <div class="mt-3 grid gap-2 sm:grid-cols-2">
      <Button
        variant="outline"
        class="min-h-11 font-medium focus-visible:ring-foreground"
        @click="selectChoice('necessary')"
      >
        Только необходимые
      </Button>
      <Button
        class="min-h-11 border-amber-500 bg-amber-400 text-neutral-950 hover:bg-amber-300 focus-visible:ring-foreground"
        @click="selectChoice('analytics')"
      >
        Разрешить все
      </Button>
    </div>
  </aside>
</template>

<style scoped>
.cookie-banner {
  right: max(1rem, env(safe-area-inset-right));
  bottom: calc(4.5rem + env(safe-area-inset-bottom));
  left: max(1rem, env(safe-area-inset-left));
  max-width: 29rem;
  max-height: 65dvh;
  overflow-y: auto;
}

@media (min-width: 768px) {
  .cookie-banner {
    bottom: 1.25rem;
    left: auto;
  }
}
</style>
