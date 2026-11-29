<script setup lang="ts">
import { useRoute } from 'vue-router';
import GuildRaidsPage from './GuildRaidsPage.vue';

const route = useRoute();
</script>

<template>
  <GuildRaidsPage :key="String(route.params.id)" :id="Number(route.params.id)" />
</template>
