<script setup lang="ts">
import { useRoute } from 'vue-router';
import AuctionLotDetail from './AuctionLotDetail.vue';

const route = useRoute();
</script>

<template>
  <AuctionLotDetail
    :key="route.path"
    :guild-id="Number(route.params.id)"
    :lot-id="Number(route.params.lotId)"
  />
</template>
