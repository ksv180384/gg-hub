<script setup lang="ts">
import { GuildRoulettePage } from '@/widgets/guild-roulette';
</script>

<template>
  <GuildRoulettePage :key="String($route.params.id)" />
</template>
