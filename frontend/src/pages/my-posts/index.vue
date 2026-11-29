<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { FileText, Plus } from '@lucide/vue';
import { postsApi, type Post } from '@/shared/api/postsApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import MyPostCard from './MyPostCard.vue';

const posts = ref<Post[]>([]);
const loading = ref(true);
const error = ref('');

async function loadPosts() {
  loading.value = true;
  error.value = '';
  try {
    posts.value = await postsApi.getMyPosts();
  } catch (cause) {
    error.value = cause instanceof Error && cause.message ? cause.message : 'Не удалось загрузить посты.';
  } finally {
    loading.value = false;
  }
}

onMounted(loadPosts);
</script>

<template>
  <JournalFeed aria-labelledby="my-posts-heading">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 id="my-posts-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">Мои посты</h1>
      <Button as-child class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: 'my-posts-create' }">
          <Plus aria-hidden="true" />
          Добавить пост
        </RouterLink>
      </Button>
    </header>

    <Card v-if="loading" role="status" class="grid gap-4 p-5 shadow-none sm:p-8">
      <span class="sr-only">Загрузка постов</span>
      <Skeleton class="h-6 w-3/5" />
      <Skeleton class="h-4 w-32" />
      <Skeleton class="h-12 w-full" />
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-4 p-5 shadow-none sm:p-8">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" @click="loadPosts">Повторить</Button>
    </Card>
    <Card v-else-if="!posts.length" class="grid justify-items-center gap-4 px-5 py-14 text-center shadow-none">
      <FileText class="size-8 text-muted-foreground" aria-hidden="true" />
      <p class="font-medium">У вас пока нет постов.</p>
    </Card>
    <template v-else>
      <MyPostCard v-for="post in posts" :key="post.id" :post="post" />
    </template>
  </JournalFeed>
</template>
