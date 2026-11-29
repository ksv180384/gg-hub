<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ImagePlus, Trash2, Undo2, UserRound } from '@lucide/vue';
import type { Character } from '@/shared/api/charactersApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Button, Card, Label } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{
  character: Character | null;
  name: string;
  disabled: boolean;
  error?: string;
}>();
const file = defineModel<File | null>('file', { required: true });
const remove = defineModel<boolean>('remove', { required: true });
const useProfile = defineModel<boolean>('useProfile', { required: true });
const auth = useAuthStore();
const input = ref<HTMLInputElement | null>(null);
const preview = ref('');
const dragging = ref(false);
const fileError = ref('');
const acceptedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const accountAvatar = computed(() => storageImageUrl(auth.user?.avatar_url));
const savedAvatar = computed(() => {
  const character = props.character;
  if (!character) return '';
  if (character.own_avatar_url !== undefined) return storageImageUrl(character.own_avatar_url);
  return !character.use_profile_avatar || !accountAvatar.value ? storageImageUrl(character.avatar_url) : '';
});
const displayed = computed(() => useProfile.value && accountAvatar.value
  ? accountAvatar.value
  : preview.value || (!remove.value && savedAvatar.value) || '');

watch(file, (value, _, onCleanup) => {
  const url = value ? URL.createObjectURL(value) : '';
  preview.value = url;
  if (url) onCleanup(() => URL.revokeObjectURL(url));
});

function choose(value?: File) {
  if (!value || props.disabled) return;
  if (!acceptedTypes.includes(value.type) || value.size > 5 * 1024 * 1024) {
    fileError.value = 'Выберите JPEG, PNG, GIF или WebP размером до 5 МБ.';
    return;
  }
  fileError.value = '';
  file.value = value;
  remove.value = false;
  useProfile.value = false;
}

function onFileInput(event: Event) {
  const target = event.target as HTMLInputElement;
  choose(target.files?.[0]);
  target.value = '';
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  choose(event.dataTransfer?.files[0]);
}

function discardImage() {
  fileError.value = '';
  if (file.value) file.value = null;
  else remove.value = !remove.value;
}
</script>

<template>
  <Card role="region" aria-labelledby="character-avatar-heading" class="grid min-w-0 content-start gap-4 rounded-2xl p-5 shadow-none sm:p-6">
    <h2 id="character-avatar-heading" class="text-lg font-semibold tracking-tight">Аватар</h2>
    <input
      ref="input"
      type="file"
      :accept="acceptedTypes.join(',')"
      :disabled="disabled"
      hidden
      @change="onFileInput"
    />
    <button
      type="button"
      aria-label="Загрузить аватар персонажа"
      :disabled="disabled"
      class="grid min-w-0 justify-items-center gap-3 rounded-xl border border-dashed bg-muted/25 px-3 py-5 text-center hover:border-foreground/50 focus-visible:outline-2 focus-visible:outline-ring"
      :class="{ 'border-foreground bg-muted': dragging }"
      @click="input?.click()"
      @dragover.prevent="dragging = !disabled"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <Avatar
        v-if="displayed || name.trim()"
        :src="displayed"
        alt="Аватар персонажа"
        :fallback="name.trim().slice(0, 2).toUpperCase() || '—'"
        class="size-20 rounded-2xl border"
        fallback-class="rounded-none bg-muted text-2xl font-semibold text-muted-foreground"
      />
      <span v-else class="grid size-20 place-items-center rounded-2xl border bg-muted text-muted-foreground">
        <UserRound class="size-8" aria-hidden="true" />
      </span>
      <span class="inline-flex items-center gap-2 text-sm font-semibold">
        <ImagePlus class="size-4" aria-hidden="true" />
        Выбрать изображение
      </span>
      <span class="text-xs leading-relaxed text-muted-foreground">JPEG, PNG, GIF или WebP до 5 МБ</span>
    </button>
    <p v-if="fileError || error" role="alert" class="text-sm text-destructive">{{ fileError || error }}</p>
    <div v-if="file || character?.avatar || savedAvatar" class="grid min-w-0 justify-items-start gap-1">
      <span v-if="file" class="text-xs text-muted-foreground wrap-anywhere">{{ file.name }}</span>
      <Button variant="ghost" size="sm" class="-ml-2" :disabled="disabled" @click="discardImage">
        <Undo2 v-if="remove" aria-hidden="true" />
        <Trash2 v-else aria-hidden="true" />
        {{ file ? 'Отменить загрузку' : remove ? 'Вернуть аватар' : 'Убрать аватар персонажа' }}
      </Button>
    </div>
    <Label for="character-profile-avatar" class="flex cursor-pointer items-center gap-2.5 border-t pt-4 leading-snug">
      <input
        id="character-profile-avatar"
        v-model="useProfile"
        type="checkbox"
        :disabled="disabled"
        class="size-4 shrink-0 accent-foreground"
      />
      Использовать аватар профиля
    </Label>
  </Card>
</template>
