<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { GuildPollsPage } from '@/widgets/guild-polls';

const route = useRoute();
const guildId = computed(() => Number(route.params.id));
</script>

<template>
  <GuildPollsPage :key="guildId" :guild-id="guildId" />
</template>
