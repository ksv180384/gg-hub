<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Eye, Pencil, Save } from '@lucide/vue';
import { Button, Input, Label, Select, type SelectOption } from '@/shared/ui';
import PostPreviewContent from '@/shared/ui/post/PostPreviewContent.vue';
import RichTextEditor from '@/shared/ui/rich-text-editor/RichTextEditor.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import { guildsApi } from '@/shared/api/guildsApi';
import { postsApi, type CreatePostPayload, type Post } from '@/shared/api/postsApi';
import PostPublicationChannel from './PostPublicationChannel.vue';

const props = defineProps<{ postId?: number | null }>();
const router = useRouter();
const route = useRoute();
const siteContext = useSiteContextStore();
const postId = computed(() => props.postId ?? (Number(route.params.id) || null));
const isEdit = computed(() => postId.value !== null);

const title = ref('');
const body = ref('');
const characterId = ref<number | null>(null);
const guildId = ref<number | null>(null);
const characters = ref<Character[]>([]);
const guildPermissions = ref<string[]>([]);
const isVisibleGlobal = ref(false);
const isVisibleGuild = ref(false);
const globalVisibilityType = ref<CreatePostPayload['global_visibility_type']>(null);
type Status = CreatePostPayload['status_global'];
type LockedStatus = 'pending' | 'blocked';
const statusGlobal = ref<Status>('draft');
const statusGuild = ref<Status>('draft');
const lockedGlobal = ref<LockedStatus>();
const lockedGuild = ref<LockedStatus>();
const isBlocked = computed(() => lockedGlobal.value === 'blocked' && lockedGuild.value === 'blocked');
const bodyPreviewMode = ref(false);
const initializing = ref(true);
const loading = ref(false);
const loadError = ref('');
const submitError = ref('');

const character = computed(() => characters.value.find(item => item.id === characterId.value));
const characterOptions = computed<SelectOption[]>(() =>
  characters.value.map(item => ({ value: String(item.id), label: item.name })),
);
const canWriteToGuild = computed(() => guildPermissions.value.includes(isEdit.value ? 'redaktirovat-post' : 'dobavliat-post'));
const canSignAsGuild = computed(() => guildPermissions.value.includes('sozdavat-posty-ot-imeni-gildii'));
const signatureOptions = computed<SelectOption[]>(() => {
  const options: SelectOption[] = [
    { value: 'character', label: 'Имя персонажа' },
    { value: 'anonymous', label: 'Анонимно' },
  ];
  if (isVisibleGlobal.value) {
    options.push({ value: 'guild', label: 'От имени гильдии', disabled: !canSignAsGuild.value });
  }
  return options;
});

const signature = computed({
  get: () => globalVisibilityType.value ?? 'character',
  set: (value: string) => {
    globalVisibilityType.value = value === 'anonymous' || value === 'guild' ? value : null;
  },
});
const guildHint = computed(() => {
  if (lockedGuild.value) return 'Статус меняет модератор.';
  if (!guildId.value) return 'Выберите персонажа из гильдии.';
  if (!canWriteToGuild.value) return 'Нет прав на публикацию в гильдии.';
  if (isVisibleGuild.value && statusGuild.value === 'published' && !guildPermissions.value.includes('publikovat-post')) {
    return 'Публикацию одобряет модератор гильдии.';
  }
  return '';
});

watch(isVisibleGlobal, (visible) => {
  if (!visible && globalVisibilityType.value === 'guild') globalVisibilityType.value = null;
});

watch(guildId, async (id, _, onCleanup) => {
  guildPermissions.value = [];
  if (!id) return;
  let current = true;
  onCleanup(() => {
    current = false;
  });
  try {
    const guild = await guildsApi.getGuildForSettings(id);
    if (current) guildPermissions.value = guild.my_permission_slugs ?? [];
  } catch {
    // Сохранённые настройки остаются доступны для просмотра.
  }
});

function selectCharacter(value: string) {
  const selected = characters.value.find(item => String(item.id) === value);
  if (!selected) return;
  characterId.value = selected.id;
  const nextGuild = selected.guild?.id ?? null;
  if (nextGuild !== guildId.value) {
    guildId.value = nextGuild;
    isVisibleGuild.value = false;
    if (globalVisibilityType.value === 'guild') globalVisibilityType.value = null;
  }
}

function editableStatus(status: Post['status_global']): Status {
  if (status === 'published' || status === 'hidden' || status === 'rejected') return status;
  return 'draft';
}

function lockedStatus(status: Post['status_global']) {
  return status === 'blocked' || status === 'pending' ? status : undefined;
}

async function loadInitialData() {
  initializing.value = true;
  loadError.value = '';
  try {
    const gameId = siteContext.game?.id;
    const [items, post] = await Promise.all([
      gameId ? charactersApi.getCharacters(gameId) : [],
      postId.value ? postsApi.getPost(postId.value) : null,
    ]);
    characters.value = items;
    if (post) {
      title.value = post.title ?? '';
      const content = post.body ?? '';
      body.value = content.startsWith('<') ? content : `<p>${content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>')}</p>`;
      characterId.value = post.character_id ?? null;
      guildId.value = post.guild_id ?? null;
      isVisibleGlobal.value = post.is_visible_global;
      isVisibleGuild.value = post.is_visible_guild;
      globalVisibilityType.value = post.is_global_as_guild ? 'guild' : post.is_anonymous ? 'anonymous' : null;
      statusGlobal.value = editableStatus(post.status_global);
      statusGuild.value = editableStatus(post.status_guild);
      lockedGlobal.value = lockedStatus(post.status_global);
      lockedGuild.value = lockedStatus(post.status_guild);
    } else {
      characterId.value = (items.find(item => item.is_main) ?? items[0])?.id ?? null;
      guildId.value = character.value?.guild?.id ?? null;
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Не удалось загрузить форму.';
  } finally {
    initializing.value = false;
  }
}

function publicationStatus(visible: boolean, selected: Status, locked?: LockedStatus): Status {
  if (locked === 'pending') return 'pending';
  if (!visible || locked === 'blocked') return 'hidden';
  return selected;
}

async function submit() {
  if (loading.value || isBlocked.value || loadError.value || initializing.value) return;
  if (!title.value.trim()) {
    submitError.value = 'Введите заголовок поста.';
    return;
  }
  if (!characterId.value) {
    submitError.value = 'Выберите персонажа.';
    return;
  }
  const content = new DOMParser().parseFromString(body.value, 'text/html').body;
  if (!content.textContent?.trim() && !content.querySelector('img, iframe, [data-video-embed]')) {
    submitError.value = 'Добавьте текст, изображение или видео.';
    return;
  }

  loading.value = true;
  submitError.value = '';
  try {
    const payload: CreatePostPayload = {
      title: title.value.trim(),
      body: body.value,
      character_id: characterId.value,
      guild_id: guildId.value,
      game_id: siteContext.game?.id ?? null,
      is_visible_global: isVisibleGlobal.value,
      is_visible_guild: isVisibleGuild.value,
      global_visibility_type: isVisibleGlobal.value || (isVisibleGuild.value && globalVisibilityType.value === 'anonymous')
        ? globalVisibilityType.value : null,
      status_global: publicationStatus(isVisibleGlobal.value, statusGlobal.value, lockedGlobal.value),
      status_guild: publicationStatus(isVisibleGuild.value, statusGuild.value, lockedGuild.value),
    };
    if (postId.value) {
      await postsApi.updatePost(postId.value, payload);
    } else {
      await postsApi.createPost(payload);
    }
    await router.push({ name: 'my-posts' });
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : 'Не удалось сохранить пост.';
  } finally {
    loading.value = false;
  }
}

onMounted(loadInitialData);
</script>

<template>
  <section class="composer mx-auto grid w-full max-w-[80rem] gap-5 px-4 py-6 md:gap-7 md:px-8 md:py-9">
    <header class="grid justify-items-start gap-3">
      <RouterLink :to="{ name: 'my-posts' }" class="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft class="size-4" aria-hidden="true" />
        Мои посты
      </RouterLink>
      <h1 class="text-2xl font-semibold tracking-tight md:text-3xl">
        {{ isEdit ? 'Редактирование поста' : 'Новый пост' }}
      </h1>
    </header>

    <p v-if="initializing" role="status">Загрузка…</p>
    <div v-else-if="loadError" role="alert" class="space-y-3">
      <p>{{ loadError }}</p>
      <Button variant="outline" @click="loadInitialData">Повторить</Button>
    </div>
    <p v-else-if="isBlocked" role="status" class="rounded-xl border bg-card p-5">
      Пост заблокирован в обоих журналах. Редактирование недоступно.
    </p>
    <form v-else class="composer-grid grid items-start gap-5" @submit.prevent="submit">
      <section class="min-w-0 space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
        <div class="grid gap-2">
          <Label for="title" class="font-semibold">Заголовок</Label>
          <Input
            id="title"
            v-model="title"
            maxlength="255"
            required
            placeholder="Название поста"
            class="h-auto rounded-none border-0 border-b bg-transparent px-0 pb-3 text-xl font-semibold tracking-tight md:text-2xl"
          />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-sm font-semibold">Содержание</h2>
          <div role="group" aria-label="Режим редактора" class="inline-flex rounded-lg bg-muted p-1">
            <button
              v-for="mode in [{ preview: false, label: 'Текст', icon: Pencil }, { preview: true, label: 'Предпросмотр', icon: Eye }]"
              :key="mode.label"
              type="button"
              :aria-pressed="bodyPreviewMode === mode.preview"
              class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
              @click="bodyPreviewMode = mode.preview"
            >
              <component :is="mode.icon" class="size-3.5" aria-hidden="true" />
              {{ mode.label }}
            </button>
          </div>
        </div>
        <RichTextEditor
          v-show="!bodyPreviewMode"
          v-model="body"
          placeholder="Напишите текст поста…"
          :disabled="loading"
        />
        <div v-if="bodyPreviewMode" class="min-h-64 space-y-4" aria-label="Предпросмотр поста">
          <h2 v-if="title" class="break-words text-xl font-semibold">{{ title }}</h2>
          <PostPreviewContent v-if="body" :content="body" :is-html="true" layout="stacked" />
          <p v-else class="text-sm text-muted-foreground">Пока нет содержимого.</p>
        </div>
      </section>

      <aside class="grid min-w-0 gap-5">
        <section class="rounded-2xl border bg-card p-4 sm:p-5">
          <h2 class="pb-4 font-semibold">Публикация</h2>
          <PostPublicationChannel
            v-model:visible="isVisibleGlobal"
            v-model:status="statusGlobal"
            scope="global"
            title="Общий журнал"
            :locked="lockedGlobal"
            :hint="lockedGlobal ? 'Статус меняет модератор.' : 'Публикацию одобряет модератор.'"
          />
          <PostPublicationChannel
            v-model:visible="isVisibleGuild"
            v-model:status="statusGuild"
            scope="guild"
            title="Журнал гильдии"
            :locked="lockedGuild"
            :unavailable="!canWriteToGuild"
            :hint="guildHint"
            :guild-name="character?.guild?.name"
          />
        </section>

        <section class="grid gap-3 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 class="font-semibold">Автор</h2>
          <Label for="character" class="text-xs text-muted-foreground">Персонаж</Label>
          <Select
            id="character"
            :model-value="characterId == null ? '' : String(characterId)"
            :options="characterOptions"
            :placeholder="characters.length ? 'Выберите персонажа' : 'Нет персонажей'"
            :disabled="!characters.length || !!lockedGuild || (!!lockedGlobal && globalVisibilityType === 'guild')"
            content-class="reading-theme min-w-(--radix-select-trigger-width)"
            @update:model-value="selectCharacter"
          />
          <Label for="signature" class="text-xs text-muted-foreground">Подпись поста</Label>
          <Select
            id="signature"
            v-model="signature"
            :options="signatureOptions"
            :disabled="!!lockedGlobal || (!isVisibleGlobal && !isVisibleGuild)"
            content-class="reading-theme min-w-(--radix-select-trigger-width)"
          />
        </section>
        <p v-if="submitError" role="alert" class="text-sm text-destructive">{{ submitError }}</p>
        <Button type="submit" :disabled="loading" class="w-full gap-2">
          <Save class="size-4" aria-hidden="true" />
          {{ loading ? 'Сохранение…' : 'Сохранить пост' }}
        </Button>
      </aside>
    </form>
  </section>
</template>

<style scoped>
.composer {
  container-type: inline-size;
}

@container (min-width: 54rem) {
  .composer-grid {
    grid-template-columns: minmax(0, 1fr) 16rem;
  }
}
</style>
