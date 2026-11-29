<script setup lang="ts">
import { GuildSettingsPage } from '@/widgets/guild-settings';
</script>

<template>
  <GuildSettingsPage :key="String($route.params.id)" />
</template>

