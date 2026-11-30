<script setup lang="ts">
import { ImagePlus } from '@lucide/vue';
import { Button, Card, Input, Label } from '@/shared/ui';
import { gamesApi, type Game } from '@/shared/api/gamesApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { ref, computed, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';

const ACCEPT_IMAGES = 'image/jpeg,image/png,image/jpg,image/gif,image/webp';

const props = defineProps<{ game: Game }>();
const emit = defineEmits<{ (e: 'update:game', game: Game): void }>();

const router = useRouter();
const name = ref(props.game.name);
const slug = ref(props.game.slug);
const description = ref(props.game.description ?? '');
const maxClassesPerCharacter = ref(String(props.game.max_classes_per_character ?? 1));
const partySize = ref(String(props.game.party_size ?? 1));
const imageFile = ref<File | null>(null);
const imagePreview = ref<string | null>(null);
const removeImage = ref(false);
const dragOver = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const submitting = ref(false);
const error = ref<string | null>(null);
const fieldErrors = ref<Record<string, string>>({});

const canSubmit = computed(() => name.value.trim().length > 0 && slug.value.trim().length > 0);

const displayImageUrl = computed(() => {
  if (imagePreview.value) return imagePreview.value;
  if (removeImage.value || !props.game?.image) return null;
  return storageImageUrl(props.game.image);
});

onBeforeUnmount(() => {
  if (imagePreview.value) URL.revokeObjectURL(imagePreview.value);
});

function setImageFile(file: File | null) {
  if (imagePreview.value) URL.revokeObjectURL(imagePreview.value);
  imageFile.value = file ?? null;
  imagePreview.value = file ? URL.createObjectURL(file) : null;
  if (file) removeImage.value = false;
}

function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  if (file?.type.startsWith('image/')) setImageFile(file);
  target.value = '';
}

function onDrop(e: DragEvent) {
  dragOver.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file?.type.startsWith('image/')) setImageFile(file);
  e.preventDefault();
}

function onDragOver(e: DragEvent) {
  dragOver.value = true;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'copy';
}

function onDragLeave() {
  dragOver.value = false;
}

function openFilePicker() {
  fileInputRef.value?.click();
}

function markRemoveImage() {
  removeImage.value = true;
  setImageFile(null);
}

function clearNewImage() {
  setImageFile(null);
}

async function submit() {
  if (!canSubmit.value || submitting.value) return;
  submitting.value = true;
  error.value = null;
  fieldErrors.value = {};
  try {
    const updated = await gamesApi.updateGame(props.game.id, {
      name: name.value.trim(),
      slug: slug.value.trim(),
      description: description.value.trim(),
      image: imageFile.value || undefined,
      remove_image: removeImage.value,
      max_classes_per_character: Number(maxClassesPerCharacter.value || 1),
      party_size: parseInt(partySize.value, 10) || 1,
    });
    emit('update:game', updated);
    await router.push('/admin/games');
  } catch (e: unknown) {
    const err = e as Error & { errors?: Record<string, string[]> };
    if (err.errors) {
      fieldErrors.value = Object.fromEntries(
        Object.entries(err.errors).map(([k, v]) => [k, Array.isArray(v) ? (v[0] ?? '') : String(v)])
      ) as Record<string, string>;
    }
    error.value = err.message ?? 'Не удалось сохранить изменения';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <Card class="space-y-5 p-5 shadow-none sm:p-6">
      <h2 class="text-lg font-semibold tracking-tight">Карточка игры</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-2">
          <Label for="name">Название игры</Label>
          <Input id="name" v-model="name" maxlength="255" required />
          <p v-if="fieldErrors.name" class="text-sm text-destructive">{{ fieldErrors.name }}</p>
        </div>
        <div class="space-y-2">
          <Label for="slug">URL-идентификатор</Label>
          <Input id="slug" v-model="slug" maxlength="255" required />
          <p v-if="fieldErrors.slug" class="text-sm text-destructive">{{ fieldErrors.slug }}</p>
        </div>
      </div>
      <div class="space-y-2">
        <Label for="description">Описание</Label>
        <textarea
          id="description"
          v-model="description"
          placeholder="Краткое описание игры"
          rows="3"
          class="block w-full rounded-md border bg-muted/25 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        />
        <p v-if="fieldErrors.description" class="text-sm text-destructive">{{ fieldErrors.description }}</p>
      </div>
      <div class="space-y-2">
        <p class="text-sm font-medium">Изображение игры</p>
        <input ref="fileInputRef" type="file" :accept="ACCEPT_IMAGES" hidden @change="onFileChange" />
        <button
          type="button"
          class="flex w-full items-center gap-4 rounded-xl border border-dashed p-3 text-left transition-colors hover:bg-muted/50"
          :class="dragOver ? 'border-primary bg-primary/5' : 'bg-muted/20'"
          @click="openFilePicker"
          @drop="onDrop"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
        >
          <img
            v-if="displayImageUrl"
            :src="displayImageUrl"
            alt=""
            class="size-16 shrink-0 rounded-lg border bg-card object-contain"
          />
          <span v-else class="grid size-14 shrink-0 place-items-center rounded-lg border bg-card">
            <ImagePlus class="size-6 text-muted-foreground" aria-hidden="true" />
          </span>
          <span class="space-y-1">
            <span class="block text-sm font-semibold">
              {{ displayImageUrl ? 'Заменить изображение' : 'Выбрать изображение' }}
            </span>
            <span class="block text-xs text-muted-foreground">JPEG, PNG, GIF или WebP до 2 МБ</span>
          </span>
        </button>
        <div v-if="displayImageUrl || removeImage" class="flex flex-wrap gap-2">
          <Button v-if="displayImageUrl" size="sm" variant="ghost" @click="markRemoveImage">
            Удалить изображение
          </Button>
          <Button v-if="imageFile" size="sm" variant="ghost" @click="clearNewImage">
            Отменить замену
          </Button>
          <Button v-if="removeImage && game.image" size="sm" variant="ghost" @click="removeImage = false">
            Восстановить изображение
          </Button>
        </div>
        <p v-if="fieldErrors.image" class="text-sm text-destructive">{{ fieldErrors.image }}</p>
      </div>
    </Card>

    <Card class="space-y-4 p-5 shadow-none sm:p-6">
      <h2 class="text-lg font-semibold tracking-tight">Игровые параметры</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-2">
          <Label for="max-classes">Максимум классов у персонажа</Label>
          <Input id="max-classes" v-model="maxClassesPerCharacter" type="number" min="0" max="255" />
          <p v-if="fieldErrors.max_classes_per_character" class="text-sm text-destructive">
            {{ fieldErrors.max_classes_per_character }}
          </p>
        </div>
        <div class="space-y-2">
          <Label for="party-size">Размер пати</Label>
          <Input id="party-size" v-model="partySize" type="number" min="1" max="65535" />
          <p v-if="fieldErrors.party_size" class="text-sm text-destructive">{{ fieldErrors.party_size }}</p>
        </div>
      </div>
    </Card>
    <p v-if="error" role="alert" class="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {{ error }}
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <Button type="submit" :disabled="!canSubmit || submitting">
        {{ submitting ? 'Сохранение…' : 'Сохранить изменения' }}
      </Button>
      <Button variant="ghost" @click="router.push('/admin/games')">Отмена</Button>
    </div>
  </form>
</template>
