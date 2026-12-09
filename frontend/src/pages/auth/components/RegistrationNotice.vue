<script setup lang="ts">
defineProps<{
  socialLogin?: boolean;
}>();
</script>

<template>
  <p class="text-sm leading-relaxed text-muted-foreground">
    <template v-if="socialLogin">Если у вас ещё нет аккаунта, при первом входе через Яндекс он будет создан.</template>
    Создавая аккаунт, вы принимаете
    <a href="/legal/terms.html" target="_blank" rel="noopener" class="underline">условия использования GG Hub</a>.
    Как мы используем ваши данные, описано в
    <a href="/legal/privacy.html" target="_blank" rel="noopener" class="underline">политике обработки персональных данных</a>.
  </p>
</template>
