<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { BookOpen, RefreshCw } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { postsApi, type Post } from '@/shared/api/postsApi';
import { Button, Card, Label, Select, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import JournalPostCard from '@/shared/ui/post/JournalPostCard.vue';

const props = defineProps<{ guildId: number }>();

const sections = [
  { value: 'published', label: 'Опубликованные', empty: 'В журнале гильдии пока нет постов.' },
  { value: 'pending', label: 'Ожидают публикации', empty: 'Нет постов, ожидающих публикации.' },
  { value: 'blocked', label: 'Заблокированные', empty: 'Нет заблокированных постов.' },
] as const;

type Section = typeof sections[number]['value'];
interface PostList {
  posts: Post[];
  state: 'idle' | 'loading' | 'ready' | 'error';
}

const guild = ref<Guild | null>(null);
const notFound = ref(false);
const canModerate = computed(() => guild.value?.my_permission_slugs?.includes('publikovat-post'));
const activeSection = ref<Section>('published');
const lists = reactive<Record<Section, PostList>>({
  published: { posts: [], state: 'idle' },
  pending: { posts: [], state: 'idle' },
  blocked: { posts: [], state: 'idle' },
});
const activeList = computed(() => lists[activeSection.value]);
const emptyMessage = computed(() => sections.find(section => section.value === activeSection.value)?.empty);
const pendingCount = computed(() => lists.pending.state === 'ready' ? lists.pending.posts.length : null);
const mobileOptions = computed(() => sections.map(({ value, label }) => ({
  value,
  label: value === 'pending' && pendingCount.value !== null ? label + ' (' + pendingCount.value + ')' : label,
})));

function postLocation(postId: number) {
  return {
    name: 'guild-post-show',
    params: { id: props.guildId, postId },
  };
}

async function loadPosts(section: Section) {
  const list = lists[section];
  if (list.state === 'loading' || (section !== 'published' && !canModerate.value)) return;
  list.state = 'loading';
  try {
    if (section === 'pending') {
      list.posts = await postsApi.getGuildPendingPosts(props.guildId);
    } else {
      const options = section === 'blocked' ? { filter: 'blocked' as const } : undefined;
      list.posts = await postsApi.getGuildPosts(props.guildId, options);
    }
    list.state = 'ready';
  } catch (error) {
    list.state = 'error';
    if ((error as ApiError).status === 404) notFound.value = true;
  }
}

function selectSection(value: string) {
  const section = sections.find(item => item.value === value);
  if (!section || !canModerate.value || section.value === activeSection.value) return;
  activeSection.value = section.value;
  if (section.value === 'blocked' || lists[section.value].state === 'idle') {
    void loadPosts(section.value);
  }
}

async function recordPlayback(post: Post) {
  if (await postsApi.recordGuildPostView(props.guildId, post.id)) {
    post.views_count = (post.views_count ?? 0) + 1;
  }
}

onMounted(async () => {
  try {
    guild.value = await guildsApi.getGuildForSettings(props.guildId);
  } catch (error) {
    if ((error as ApiError).status === 404) {
      notFound.value = true;
      return;
    }
  }
  await loadPosts('published');
  if (canModerate.value && !notFound.value && lists.pending.state === 'idle') {
    void loadPosts('pending');
  }
});
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <JournalFeed v-else aria-labelledby="guild-journal-heading">
    <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 id="guild-journal-heading" class="text-2xl font-semibold tracking-tight md:text-3xl">
        Журнал гильдии
      </h1>
      <GuildIdentityLink v-if="guild?.name" :guild="guild" />
    </header>

    <div class="grid min-w-0 gap-4 sm:gap-5">
      <div v-if="canModerate">
        <div class="sm:hidden">
          <Label for="guild-journal-section" class="sr-only">Раздел журнала</Label>
          <Select
            id="guild-journal-section"
            :model-value="activeSection"
            :options="mobileOptions"
            trigger-class="h-11 rounded-lg bg-card"
            content-class="reading-theme"
            @update:model-value="selectSection"
          />
        </div>
        <div
          role="group"
          aria-label="Раздел журнала"
          class="hidden w-fit max-w-full flex-wrap gap-1 rounded-xl border bg-muted/50 p-1 sm:flex"
        >
          <Button
            v-for="section in sections"
            :key="section.value"
            variant="ghost"
            size="sm"
            class="h-10 rounded-lg px-3 text-sm"
            :class="activeSection === section.value && 'bg-foreground text-background hover:bg-foreground hover:text-background'"
            :aria-pressed="activeSection === section.value"
            @click="selectSection(section.value)"
          >
            {{ section.label }}
            <span
              v-if="section.value === 'pending' && pendingCount !== null"
              class="rounded-full bg-current/10 px-2 text-xs tabular-nums"
            >
              {{ pendingCount }}
            </span>
          </Button>
        </div>
      </div>

      <Card
        v-if="activeList.state === 'error'"
        class="grid justify-items-center gap-4 px-5 py-12 text-center shadow-none"
      >
        <p role="alert" class="font-medium">Не удалось загрузить посты.</p>
        <Button variant="outline" @click="loadPosts(activeSection)">
          <RefreshCw aria-hidden="true" />
          Повторить
        </Button>
      </Card>
      <Card v-else-if="activeList.state !== 'ready'" role="status" class="grid gap-5 p-5 shadow-none sm:p-8">
        <span class="sr-only">Загрузка постов…</span>
        <Skeleton class="h-6 w-3/5" />
        <div aria-hidden="true" class="flex items-center gap-3">
          <Skeleton class="size-9 rounded-full" />
          <Skeleton class="h-3 w-28" />
        </div>
        <Skeleton class="h-4 w-4/5" />
      </Card>
      <Card
        v-else-if="!activeList.posts.length"
        role="status"
        class="grid justify-items-center gap-3 px-5 py-12 text-center shadow-none"
      >
        <span class="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
          <BookOpen aria-hidden="true" class="size-6" />
        </span>
        <p class="font-medium">{{ emptyMessage }}</p>
      </Card>
      <template v-else>
        <JournalPostCard
          v-for="post in activeList.posts"
          :key="post.id"
          :post="post"
          date-type="guild"
          link-preview
          :post-to="postLocation(post.id)"
          :comments-to="{ ...postLocation(post.id), hash: '#comments' }"
          :record-playback="recordPlayback"
        />
      </template>
    </div>
  </JournalFeed>
</template>
