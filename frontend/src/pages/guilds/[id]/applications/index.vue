<script setup lang="ts">
import { useRoute } from 'vue-router';
import GuildApplicationsPage from './GuildApplicationsPage.vue';

const route = useRoute();
</script>

<template>
  <GuildApplicationsPage :key="String(route.params.id)" :guild-id="Number(route.params.id)" />
</template>
