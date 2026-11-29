<script setup lang="ts">
import { useRoute } from 'vue-router';
import { GuildBankPage } from '@/widgets/guild-bank';

const route = useRoute();
</script>

<template>
  <GuildBankPage :key="String(route.params.id)" :guild-id="Number(route.params.id)" />
</template>
