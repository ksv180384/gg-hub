<script setup lang="ts">
import GuildActivityLogPage from '@/widgets/guild-activity/ui/GuildActivityLogPage.vue';
</script>

<template>
  <GuildActivityLogPage :key="String($route.params.id)" :guild-id="Number($route.params.id)" />
</template>
