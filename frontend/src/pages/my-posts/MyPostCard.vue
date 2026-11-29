<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { Globe, LockKeyhole, Pencil, Shield } from '@lucide/vue';
import type { Post } from '@/shared/api/postsApi';
import { Badge } from '@/shared/ui';
import JournalPostCard from '@/shared/ui/post/JournalPostCard.vue';

const props = defineProps<{ post: Post }>();

const editTo = computed(() => {
  if (props.post.status_global === 'blocked' && props.post.status_guild === 'blocked') {
    return undefined;
  }
  return { name: 'my-posts-edit', params: { id: props.post.id } };
});

const publications = computed(() => [
  {
    title: 'Общий журнал',
    icon: Globe,
    visible: props.post.is_visible_global,
    status: props.post.status_global,
    label: props.post.status_global_label,
  },
  {
    title: 'Журнал гильдии',
    icon: Shield,
    visible: props.post.is_visible_guild,
    status: props.post.status_guild,
    label: props.post.status_guild_label,
  },
]);
</script>

<template>
  <JournalPostCard :post="post" :post-to="editTo">
    <template #publication>
      <dl aria-label="Публикация" class="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-muted/45 px-3.5 py-2.5">
        <div v-for="item in publications" :key="item.title" class="flex flex-wrap items-center gap-2">
          <dt class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <component :is="item.icon" class="size-3.5" aria-hidden="true" />
            {{ item.title }}
          </dt>
          <dd>
            <Badge
              variant="outline"
              class="gap-1.5 rounded-full border-border bg-card px-2 py-0.5 font-medium"
            >
              <span
                aria-hidden="true"
                :data-status="item.visible ? item.status : undefined"
                class="size-1.5 shrink-0 rounded-full bg-muted-foreground/60 data-[status=published]:bg-emerald-600 data-[status=pending]:bg-amber-500 data-[status=blocked]:bg-red-500 data-[status=rejected]:bg-red-500"
              />
              {{ item.visible ? (item.label || '—') : 'Не включено' }}
            </Badge>
          </dd>
        </div>
      </dl>
    </template>
    <template #action>
      <RouterLink v-if="editTo" :to="editTo" class="reading-link inline-flex min-h-11 items-center gap-2 font-semibold">
        <Pencil class="size-4" aria-hidden="true" />
        Редактировать
      </RouterLink>
      <span v-else class="inline-flex items-center gap-2 text-muted-foreground">
        <LockKeyhole class="size-4" aria-hidden="true" />
        Редактирование недоступно
      </span>
    </template>
  </JournalPostCard>
</template>
