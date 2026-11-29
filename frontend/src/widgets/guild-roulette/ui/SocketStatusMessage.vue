<script setup lang="ts">
defineProps<{
  socketConfigured: boolean;
  socketConnectError: string | null;
  remoteSpin: boolean;
}>();
</script>

<template>
  <p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
    <span class="size-1.5 rounded-full" :class="remoteSpin ? 'bg-emerald-500' : 'bg-amber-500'" aria-hidden="true" />
    {{ remoteSpin ? 'Все участники видят одно колесо' : !socketConfigured ? 'Локальный режим' : socketConnectError ? 'Нет связи с комнатой' : 'Подключение к комнате…' }}
  </p>
</template>
