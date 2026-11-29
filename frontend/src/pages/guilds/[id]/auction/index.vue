<script setup lang="ts">
import { useRoute } from 'vue-router';
import GuildAuctionPage from './GuildAuctionPage.vue';

const route = useRoute();
</script>

<template>
  <GuildAuctionPage
    :key="String(route.params.id)"
    :guild-id="Number(route.params.id)"
    :history="route.name === 'guild-auction-history'"
  />
</template>
