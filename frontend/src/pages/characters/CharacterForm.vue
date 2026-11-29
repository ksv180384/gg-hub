<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { Check, Crown, LockKeyhole } from '@lucide/vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import type { ApiError } from '@/shared/api/errors';
import type { Game } from '@/shared/api/gamesApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Button, Card, Input, Label, SearchableSelect, Select, Spinner } from '@/shared/ui';
import CharacterAvatarField from './CharacterAvatarField.vue';
import CharacterTagField from './CharacterTagField.vue';

const props = defineProps<{
  game: Game;
  character: Character | null;
}>();
const emit = defineEmits<{ saved: [] }>();

const name = ref(props.character?.name ?? '');
const localizationId = ref(props.character ? String(props.character.localization_id) : '');
const serverId = ref<number | null>(props.character?.server_id ?? null);
const classIds = ref(props.character?.game_classes?.map(item => item.id) ?? []);
const tagIds = ref(props.character?.tags?.map(item => item.id) ?? []);
const file = ref<File | null>(null);
const removeAvatar = ref(false);
const useProfileAvatar = ref(props.character?.use_profile_avatar ?? false);
const isMain = ref(props.character?.is_main ?? false);
const saving = ref(false);
const formError = ref('');
const errors = ref<Record<string, string[]>>({});
const locked = computed(() => !!props.character?.guild);
const maxClasses = computed(() => props.game.max_classes_per_character ?? 1);

const localizations = computed(() => {
  const items = props.game.localizations ?? [];
  const current = props.character?.localization;
  return current && !items.some(item => item.id === current.id) ? [...items, current] : items;
});
const localizationOptions = computed(() => localizations.value.map(item => ({ value: String(item.id), label: item.name })));
const serverOptions = computed(() => {
  const loc = localizations.value.find(item => String(item.id) === localizationId.value);
  const servers = loc?.servers ?? [];
  const current = props.character?.server;
  const keepCurrent = current && loc?.id === props.character?.localization_id && !servers.some(item => item.id === current.id);
  return (keepCurrent ? [...servers, current] : servers).map(item => ({ value: item.id, label: item.name }));
});
const classOptions = computed(() => {
  const options = props.game.game_classes ?? [];
  const available = new Set(options.map(item => item.id));
  const assigned = props.character?.game_classes ?? [];
  return [...options, ...assigned.filter(item => classIds.value.includes(item.id) && !available.has(item.id))];
});
const canSubmit = computed(() => !saving.value && !!name.value.trim() && !!serverId.value
  && !!localizationId.value && classIds.value.length <= maxClasses.value);

function toggleClass(id: number) {
  if (classIds.value.includes(id)) {
    classIds.value = classIds.value.filter(value => value !== id);
  } else if (classIds.value.length < maxClasses.value) {
    classIds.value = [...classIds.value, id];
  }
}

function changeLocalization(value: string) {
  if (locked.value || localizationId.value === value) return;
  localizationId.value = value;
  serverId.value = null;
}

function fieldError(key: string) {
  return Object.entries(errors.value).find(([field]) => field === key || field.startsWith(key + '.'))?.[1][0];
}

async function submit() {
  if (!canSubmit.value || serverId.value == null) return;
  saving.value = true;
  formError.value = '';
  errors.value = {};
  const data = {
    name: name.value.trim(),
    localization_id: Number(localizationId.value),
    server_id: serverId.value,
    game_class_ids: classIds.value,
    tag_ids: tagIds.value,
    avatar: file.value,
    use_profile_avatar: useProfileAvatar.value,
  };
  try {
    if (props.character) {
      await charactersApi.updateCharacter(props.character.id, {
        ...data,
        is_main: isMain.value,
        remove_avatar: removeAvatar.value,
      });
    } else {
      await charactersApi.createCharacter({ ...data, game_id: props.game.id });
    }
    emit('saved');
  } catch (cause) {
    const error = cause as ApiError;
    errors.value = error.errors ?? {};
    const hasInlineError = ['name', 'localization_id', 'server_id', 'game_class_ids', 'tag_ids', 'avatar']
      .some(key => fieldError(key));
    formError.value = hasInlineError ? 'Проверьте отмеченные поля.' : error.message || 'Не удалось сохранить персонажа.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form aria-labelledby="character-editor-title" class="editor-form grid min-w-0 gap-4" @submit.prevent="submit">
    <div class="editor-layout grid min-w-0 items-start gap-4">
      <Card role="region" aria-labelledby="character-details-heading" class="character-details grid min-w-0 gap-5 rounded-2xl p-5 shadow-none sm:p-6">
        <h2 id="character-details-heading" class="text-lg font-semibold tracking-tight">Данные персонажа</h2>
        <div class="grid min-w-0 gap-2">
          <Label for="char-name">Имя персонажа</Label>
          <Input
            id="char-name"
            v-model="name"
            required
            maxlength="255"
            placeholder="Введите имя"
            :disabled="saving"
            :aria-invalid="!!fieldError('name')"
            :aria-describedby="fieldError('name') ? 'char-name-error' : undefined"
            class="h-11 rounded-lg"
          />
          <p v-if="fieldError('name')" id="char-name-error" role="alert" class="text-sm text-destructive">{{ fieldError('name') }}</p>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10.5rem),1fr))] items-start gap-4">
          <div class="grid min-w-0 gap-2">
            <Label for="char-loc">Локализация</Label>
            <Select
              id="char-loc"
              :model-value="localizationId"
              :options="localizationOptions"
              :disabled="saving || locked || !localizationOptions.length"
              :placeholder="localizationOptions.length ? 'Выберите локализацию' : 'Нет локализаций'"
              required
              trigger-class="h-11 w-full min-w-0 rounded-lg"
              content-class="reading-theme"
              @update:model-value="changeLocalization"
            />
            <p v-if="fieldError('localization_id')" role="alert" class="text-sm text-destructive">{{ fieldError('localization_id') }}</p>
          </div>
          <div class="grid min-w-0 gap-2">
            <Label for="char-server">Сервер</Label>
            <SearchableSelect
              trigger-id="char-server"
              :model-value="serverId"
              :options="serverOptions"
              :disabled="saving || locked || !serverOptions.length"
              :placeholder="!localizationId ? 'Сначала выберите локализацию' : serverOptions.length ? 'Выберите сервер' : 'Нет серверов'"
              search-placeholder="Поиск сервера"
              empty-text="Сервер не найден"
              class="h-11 min-w-0 rounded-lg bg-muted/25 shadow-none"
              content-class="reading-theme"
              @update:model-value="serverId = $event == null ? null : Number($event)"
            />
            <p v-if="fieldError('server_id')" role="alert" class="text-sm text-destructive">{{ fieldError('server_id') }}</p>
          </div>
        </div>
        <p v-if="character?.guild" class="flex items-start gap-2 text-sm text-muted-foreground">
          <LockKeyhole class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span class="wrap-anywhere">Чтобы сменить локализацию или сервер, сначала выйдите из гильдии «{{ character.guild.name }}».</span>
        </p>
        <div v-if="character" class="flex items-start gap-3 border-t pt-4">
          <Crown class="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <div class="grid min-w-0 flex-1 gap-1">
            <Label for="char-main">Основной персонаж</Label>
            <p id="char-main-hint" class="text-xs leading-relaxed text-muted-foreground">
              {{ character.is_main ? 'Чтобы сменить основного персонажа, выберите другого в его настройках.' : 'В этой игре основным может быть один ваш персонаж.' }}
            </p>
          </div>
          <input
            id="char-main"
            v-model="isMain"
            type="checkbox"
            aria-describedby="char-main-hint"
            :disabled="saving || character.is_main"
            class="mt-0.5 size-4 shrink-0 accent-foreground"
          />
        </div>
      </Card>

      <CharacterAvatarField
        v-model:file="file"
        v-model:remove="removeAvatar"
        v-model:use-profile="useProfileAvatar"
        :character="character"
        :name="name"
        :disabled="saving"
        :error="fieldError('avatar')"
        class="character-portrait"
      />

      <Card role="region" aria-labelledby="character-traits-heading" class="character-traits grid min-w-0 gap-4 rounded-2xl p-5 shadow-none sm:p-6">
        <h2 id="character-traits-heading" class="text-lg font-semibold tracking-tight">
          {{ classOptions.length ? 'Классы и теги' : 'Теги персонажа' }}
        </h2>
        <div
          v-if="classOptions.length"
          role="group"
          aria-labelledby="char-classes-title"
          aria-describedby="char-class-limit"
          class="grid min-w-0 gap-2.5"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span id="char-classes-title" class="text-sm font-medium">Классы</span>
            <span id="char-class-limit" role="status" class="text-xs text-muted-foreground">
              Выбрано {{ classIds.length }} из {{ maxClasses }}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))]">
            <Button
              v-for="item in classOptions"
              :key="item.id"
              variant="outline"
              :aria-pressed="classIds.includes(item.id)"
              :disabled="saving || (!classIds.includes(item.id) && classIds.length >= maxClasses)"
              class="h-auto min-h-11 min-w-0 justify-start gap-2 rounded-lg px-3 text-left whitespace-normal aria-pressed:border-foreground/65 aria-pressed:bg-muted"
              @click="toggleClass(item.id)"
            >
              <img
                v-if="item.image_thumb || item.image"
                :src="storageImageUrl(item.image_thumb || item.image)"
                alt=""
                class="size-6 shrink-0 rounded object-cover"
              />
              <span class="min-w-0 flex-1 wrap-anywhere">{{ item.name_ru || item.name }}</span>
              <span
                aria-hidden="true"
                class="grid size-4 shrink-0 place-items-center rounded border"
                :class="classIds.includes(item.id) ? 'border-foreground bg-foreground text-background' : 'border-muted-foreground/45'"
              >
                <Check v-if="classIds.includes(item.id)" class="size-3!" />
              </span>
            </Button>
          </div>
          <p v-if="fieldError('game_class_ids')" role="alert" class="text-sm text-destructive">{{ fieldError('game_class_ids') }}</p>
        </div>
        <CharacterTagField v-model="tagIds" :assigned="character?.tags ?? []" :disabled="saving" />
        <p v-if="fieldError('tag_ids')" role="alert" class="text-sm text-destructive">{{ fieldError('tag_ids') }}</p>
      </Card>
    </div>
    <footer class="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      <p v-if="formError" role="alert" class="mr-auto text-sm text-destructive">{{ formError }}</p>
      <Button as-child variant="outline" class="min-h-11 rounded-lg">
        <RouterLink :to="{ name: 'my-characters' }">Отмена</RouterLink>
      </Button>
      <Button type="submit" :disabled="!canSubmit" class="min-h-11 rounded-lg">
        <Spinner v-if="saving" class="size-4 text-current" />
        {{ saving ? 'Сохранение…' : character ? 'Сохранить изменения' : 'Добавить персонажа' }}
      </Button>
    </footer>
  </form>
</template>

<style scoped>
.editor-form {
  container-type: inline-size;
}

@container (min-width: 44rem) {
  .editor-layout {
    grid-template-columns: minmax(0, 1.8fr) minmax(15rem, 1fr);
    grid-template-areas:
      'details portrait'
      'traits portrait';
  }

  .character-details {
    grid-area: details;
  }

  .character-portrait {
    grid-area: portrait;
  }

  .character-traits {
    grid-area: traits;
  }
}
</style>
