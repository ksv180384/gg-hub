<script setup lang="ts">
import { computed, ref } from 'vue';
import { ShieldCheck } from '@lucide/vue';
import { postsApi, type Post } from '@/shared/api/postsApi';
import { Badge, Button, Card } from '@/shared/ui';

const props = defineProps<{ guildId: number; post: Post }>();
const emit = defineEmits<{ updated: [post: Post] }>();

const actions = {
  publish: postsApi.publishGuildPost,
  reject: postsApi.rejectGuildPost,
  block: postsApi.blockGuildPost,
  unblock: postsApi.unblockGuildPost,
};
const working = ref<keyof typeof actions | null>(null);
const error = ref('');
const pending = computed(() => props.post.status_guild === 'pending');
const canBlock = computed(() => pending.value || props.post.status_guild === 'published');
const canUnblock = computed(() => props.post.status_guild === 'blocked' && props.post.status_global !== 'blocked');

async function run(action: keyof typeof actions) {
  if (working.value) return;
  error.value = '';
  working.value = action;
  try {
    emit('updated', await actions[action](props.guildId, props.post.id));
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось изменить статус поста.';
  } finally {
    working.value = null;
  }
}
</script>

<template>
  <Card class="grid gap-3 rounded-2xl px-5 py-4 shadow-none sm:px-7">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 class="inline-flex items-center gap-2 text-sm font-semibold">
        <ShieldCheck class="size-4 text-muted-foreground" aria-hidden="true" />
        Модерация гильдии
      </h2>
      <Badge v-if="post.status_guild_label" variant="outline">{{ post.status_guild_label }}</Badge>
      <div v-if="canBlock || canUnblock" class="flex flex-wrap gap-2 sm:ml-auto">
        <template v-if="pending">
          <Button size="sm" :disabled="!!working" @click="run('publish')">Опубликовать</Button>
          <Button variant="outline" size="sm" :disabled="!!working" @click="run('reject')">Отклонить</Button>
        </template>
        <Button v-if="canBlock" variant="outline" size="sm" :disabled="!!working" @click="run('block')">
          Заблокировать
        </Button>
        <Button v-if="canUnblock" variant="outline" size="sm" :disabled="!!working" @click="run('unblock')">
          Разблокировать
        </Button>
      </div>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </Card>
</template>
