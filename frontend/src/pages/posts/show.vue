<script setup lang="ts">
import { useRoute } from 'vue-router';
import PostDetail from './PostDetail.vue';

const route = useRoute();
</script>

<template>
  <PostDetail
    :key="route.path"
    :post-id="Number(route.params.postId)"
    :guild-id="route.name === 'guild-post-show' ? Number(route.params.id) : undefined"
  />
</template>
