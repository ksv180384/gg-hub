<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import GuildRoster from './GuildRoster.vue';

const route = useRoute();
const guildId = computed(() => Number(route.params.id));
</script>

<template>
  <GuildRoster :key="guildId" :guild-id="guildId" />
</template>
