<script setup lang="ts">
import { useRoute } from 'vue-router';
import GuildEventsPage from './GuildEventsPage.vue';

const route = useRoute();
</script>

<template>
  <GuildEventsPage :key="String(route.params.id)" :guild-id="Number(route.params.id)" />
</template>
