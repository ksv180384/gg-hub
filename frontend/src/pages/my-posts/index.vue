<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { FileText, Globe, Plus, RotateCcw, Shield } from '@lucide/vue';
import { postsApi, type Post } from '@/shared/api/postsApi';
import { Button, Card, Label, Select, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { postStatusOptions } from '@/shared/ui/post/postStatusOptions';
import MyPostCard from './MyPostCard.vue';

const posts = ref<Post[]>([]);
const loading = ref(true);
const error = ref('');

const journals = [
  { scope: 'global', title: 'Общий журнал', icon: Globe },
  { scope: 'guild', title: 'Журнал гильдии', icon: Shield },
] as const;

const statusOptions = [
  { value: 'all', label: 'Все статусы' },
  ...postStatusOptions,
  { value: 'disabled', label: 'Не включено' },
];
const filters = reactive({ global: 'all', guild: 'all' });
const hasFilters = computed(() => journals.some(({ scope }) => filters[scope] !== 'all'));
const filteredPosts = computed(() =>
  posts.value.filter(post => journals.every(({ scope }) => {
    const status = post[`is_visible_${scope}`] ? post[`status_${scope}`] : 'disabled';
    return filters[scope] === 'all' || filters[scope] === status;
  })),
);

function resetFilters() {
  filters.global = 'all';
  filters.guild = 'all';
}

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

    <Card
      v-if="posts.length"
      role="group"
      aria-label="Фильтры по статусам публикации"
      class="grid min-w-0 items-end gap-3 rounded-2xl p-4 shadow-none sm:grid-cols-[1fr_1fr_auto]"
    >
      <div v-for="journal in journals" :key="journal.scope" class="grid min-w-0 gap-2">
        <Label :for="`filter-${journal.scope}`" class="flex items-center gap-2">
          <component :is="journal.icon" aria-hidden="true" class="size-4 text-muted-foreground" />
          {{ journal.title }}
        </Label>
        <Select
          :id="`filter-${journal.scope}`"
          v-model="filters[journal.scope]"
          :options="statusOptions"
          trigger-class="h-11 rounded-lg"
          content-class="reading-theme min-w-(--radix-select-trigger-width)"
        />
      </div>
      <Button
        variant="ghost"
        class="h-11 justify-self-start rounded-lg"
        :disabled="!hasFilters"
        @click="resetFilters"
      >
        <RotateCcw aria-hidden="true" />
        Сбросить фильтры
      </Button>
    </Card>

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
    <Card v-else-if="!filteredPosts.length" role="status" class="grid justify-items-center gap-4 px-5 py-14 text-center shadow-none">
      <FileText class="size-8 text-muted-foreground" aria-hidden="true" />
      <p class="font-medium">{{ hasFilters ? 'Нет постов с выбранными статусами.' : 'У вас пока нет постов.' }}</p>
    </Card>
    <template v-else>
      <MyPostCard v-for="post in filteredPosts" :key="post.id" :post="post" />
    </template>
  </JournalFeed>
</template>
