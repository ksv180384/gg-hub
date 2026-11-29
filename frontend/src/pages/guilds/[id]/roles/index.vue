<script setup lang="ts">
import GuildRolesPage from '@/widgets/guild-roles/ui/GuildRolesPage.vue';
</script>

<template>
  <GuildRolesPage :key="String($route.params.id)" :guild-id="Number($route.params.id)" />
</template>
