<script setup lang="ts">
import GameSidebarContent from './GameSidebarContent.vue';
</script>

<template>
  <aside
    class="reading-theme hidden min-h-0 w-[clamp(14rem,22vw,19rem)] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex"
    aria-label="Боковое меню"
  >
    <GameSidebarContent />
  </aside>
</template>
