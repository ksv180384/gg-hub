<script setup lang="ts">
import { useRoute } from 'vue-router';
import GuildRosterMember from './GuildRosterMember.vue';

const route = useRoute();
</script>

<template>
  <GuildRosterMember
    :key="`${route.params.id}/${route.params.characterId}`"
    :guild-id="Number(route.params.id)"
    :character-id="Number(route.params.characterId)"
  />
</template>
