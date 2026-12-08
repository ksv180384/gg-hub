<script setup lang="ts">
import { ref, watch } from 'vue';
import { X } from '@lucide/vue';
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxRoot,
  ComboboxViewport,
} from 'radix-vue';
import { postsApi, type AdminPostSuggestItem } from '@/shared/api/postsApi';
import { Button, Label } from '@/shared/ui';

const post = defineModel<AdminPostSuggestItem | null>({ required: true });
const query = ref('');
const open = ref(false);
const suggestions = ref<AdminPostSuggestItem[]>([]);
const loading = ref(false);
const failed = ref(false);

watch([query, open], ([value, isOpen], _, onCleanup) => {
  const term = value.trim();
  suggestions.value = [];
  failed.value = false;
  loading.value = Boolean(isOpen && term);
  if (!loading.value) return;

  let current = true;
  const timer = setTimeout(async () => {
    try {
      const results = await postsApi.getAdminPostsSuggest(term);
      if (current) suggestions.value = results;
    } catch {
      if (current) failed.value = true;
    } finally {
      if (current) loading.value = false;
    }
  }, 250);

  onCleanup(() => {
    current = false;
    clearTimeout(timer);
  });
});

function selectPost(item: AdminPostSuggestItem) {
  post.value = item;
  query.value = '';
  open.value = false;
}
</script>

<template>
  <div class="min-w-0 space-y-1.5">
    <Label for="comment-post">Пост</Label>
    <div v-if="post" class="flex h-10 items-center gap-2 rounded-md border bg-muted/25 pl-3 pr-1">
      <span class="min-w-0 flex-1 truncate text-sm" :title="post.title || undefined">
        {{ post.title || `Пост #${post.id}` }}
      </span>
      <Button id="comment-post" variant="ghost" size="icon" aria-label="Снять фильтр по посту" @click="post = null">
        <X aria-hidden="true" />
      </Button>
    </div>
    <!-- @vue-generic {number} -->
    <ComboboxRoot
      v-else
      v-model:open="open"
      v-model:search-term="query"
      :filter-function="(items: number[]) => items"
      class="relative"
    >
      <ComboboxAnchor>
        <ComboboxInput
          id="comment-post"
          autocomplete="off"
          placeholder="Найти по названию"
          class="h-10 w-full rounded-md border bg-muted/25 px-3 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          @focus="open = true"
        />
      </ComboboxAnchor>
      <ComboboxContent
        v-if="query.trim()"
        class="absolute z-20 mt-1 w-full rounded-lg border bg-popover text-sm text-popover-foreground shadow-lg"
      >
        <ComboboxViewport class="max-h-60 overflow-auto p-1">
          <p v-if="!suggestions.length" role="status" class="px-3 py-2 text-muted-foreground">
            {{ loading ? 'Ищем посты…' : failed ? 'Не удалось загрузить посты' : 'Посты не найдены' }}
          </p>
          <ComboboxItem
            v-for="item in suggestions"
            :key="item.id"
            :value="item.id"
            class="cursor-pointer rounded-md px-3 py-2 data-[highlighted]:bg-accent"
            @select.prevent="selectPost(item)"
          >
            <span class="block font-medium wrap-anywhere">{{ item.title || `Пост #${item.id}` }}</span>
            <span class="text-xs text-muted-foreground">{{ item.guild_name || 'Общий журнал' }}</span>
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxRoot>
  </div>
</template>
