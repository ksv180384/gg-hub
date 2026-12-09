<script setup lang="ts">
import Button from './button/Button.vue';

const apiBase = (import.meta.env.VITE_API_URL ?? '/').replace(/\/+$/, '') || '';

function socialUrl(provider: string) {
  return `${apiBase}/auth/${provider}/redirect`;
}
</script>

<template>
  <Button as-child variant="outline" class="h-11 w-full">
    <a :href="socialUrl('yandex')">
      <svg viewBox="0 0 24 24" fill="#fc3f1d" aria-hidden="true">
        <path d="M13.62 21.75h2.56V2.25h-3.78c-4.03 0-6.15 2.08-6.15 5.12 0 2.56 1.28 4.03 3.62 5.56l-4.1 8.82h2.72l4.47-9.56-1.2-.83c-1.83-1.28-2.74-2.35-2.74-4.2 0-1.88 1.28-3.22 3.44-3.22h.92l.24 19.81Z" />
      </svg>
      Войти через Яндекс
    </a>
  </Button>
</template>
