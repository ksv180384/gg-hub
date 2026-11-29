<script setup lang="ts">
import { GuildCalendarPage } from '@/widgets/guild-calendar';
</script>

<template>
  <GuildCalendarPage :key="String($route.params.id)" />
</template>
