<script setup lang="ts">
import ConstantPartyPage from './ConstantPartyPage.vue';
</script>

<template>
  <ConstantPartyPage :key="String($route.params.id)" :id="Number($route.params.id)" />
</template>
