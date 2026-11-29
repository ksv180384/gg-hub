<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Camera, Check } from '@lucide/vue';
import type { User } from '@/shared/api/authApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Button, Card, Input, Label, Spinner, TimezoneSelect } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{ user: User }>();
const auth = useAuthStore();
const name = ref(props.user.name);
const timezone = ref(props.user.timezone || 'UTC');
const fileInput = ref<HTMLInputElement | null>(null);
const file = ref<File | null>(null);
const preview = ref('');
const error = ref('');
const fileError = ref('');
const saved = ref(false);
const saving = ref(false);
const acceptedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const changed = computed(() =>
  name.value.trim() !== props.user.name || timezone.value !== (props.user.timezone || 'UTC') || Boolean(file.value),
);
const initials = computed(() => (props.user.name.trim() || props.user.email).slice(0, 2).toUpperCase());

watch(file, (value, _, onCleanup) => {
  preview.value = value ? URL.createObjectURL(value) : '';
  const url = preview.value;
  if (url) onCleanup(() => URL.revokeObjectURL(url));
});

watch([name, timezone, file], () => {
  if (saving.value) return;
  saved.value = false;
  error.value = '';
}, { flush: 'sync' });

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  input.value = '';
  if (!selected) return;
  saved.value = false;
  fileError.value = '';
  if (!acceptedTypes.includes(selected.type) || selected.size > 5 * 1024 * 1024) {
    file.value = null;
    fileError.value = 'Выберите JPEG, PNG, GIF или WebP размером до 5 МБ.';
    return;
  }
  file.value = selected;
}

async function save() {
  if (auth.loading || !changed.value) return;
  saving.value = true;
  saved.value = false;
  error.value = '';
  try {
    const { user } = await auth.updateProfile({
      name: name.value.trim(),
      timezone: timezone.value,
      avatar: file.value ?? undefined,
    });
    name.value = user.name;
    timezone.value = user.timezone || 'UTC';
    file.value = null;
    fileError.value = '';
    saved.value = true;
  } catch {
    error.value = auth.error || 'Не удалось сохранить профиль.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <form aria-label="Данные профиля" @submit.prevent="save">
      <fieldset :disabled="saving" class="min-w-0">
        <div class="grid gap-4 border-b bg-muted/20 p-4 sm:p-6">
          <div class="flex min-w-0 items-center gap-4">
            <Avatar
              :src="preview || storageImageUrl(user.avatar_url)"
              :fallback="initials"
              alt="Аватар профиля"
              class="size-16 rounded-2xl border bg-card sm:size-20"
              fallback-class="rounded-none text-xl font-semibold"
            />
            <div class="min-w-0">
              <h2 class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
                {{ user.name || 'Данные профиля' }}
              </h2>
              <p class="mt-1 text-sm text-muted-foreground wrap-anywhere" aria-label="Электронная почта">
                {{ user.email }}
              </p>
            </div>
          </div>
          <div class="grid gap-2">
            <input
              ref="fileInput"
              type="file"
              hidden
              :accept="acceptedTypes.join(',')"
              @change="selectFile"
            />
            <div class="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" class="min-h-9 rounded-lg" @click="fileInput?.click()">
                <Camera aria-hidden="true" />
                Изменить аватар
              </Button>
              <Button v-if="file" variant="ghost" size="sm" @click="file = null">Отменить выбор</Button>
            </div>
            <p v-if="fileError" role="alert" class="text-sm text-destructive">{{ fileError }}</p>
            <p v-else class="text-xs text-muted-foreground">
              {{ file ? 'Новый аватар появится после сохранения профиля.' : 'JPEG, PNG, GIF или WebP до 5 МБ.' }}
            </p>
          </div>
        </div>

        <div class="grid gap-5 p-4 sm:p-6">
          <div class="grid gap-2">
            <Label for="profile-name">Имя</Label>
            <Input
              id="profile-name"
              v-model="name"
              autocomplete="nickname"
              maxlength="255"
              aria-describedby="profile-name-hint"
            />
            <p id="profile-name-hint" class="text-xs text-muted-foreground">Можно оставить пустым.</p>
          </div>
          <div class="grid min-w-0 gap-2">
            <Label for="profile-timezone">Часовой пояс</Label>
            <TimezoneSelect id="profile-timezone" v-model="timezone" content-class="reading-theme" />
            <p class="text-xs text-muted-foreground">В этом часовом поясе отображается время на сайте.</p>
          </div>
        </div>
      </fieldset>

      <div class="flex flex-wrap items-center gap-3 border-t px-4 py-3 sm:px-6">
        <p v-if="error" role="alert" class="w-full text-sm text-destructive">{{ error }}</p>
        <span v-if="saved" role="status" class="flex items-center gap-1.5 text-sm">
          <Check class="size-4" aria-hidden="true" />
          Профиль сохранён.
        </span>
        <Button type="submit" class="ml-auto rounded-lg" :disabled="auth.loading || !changed">
          <Spinner v-if="saving" />
          {{ saving ? 'Сохранение…' : 'Сохранить профиль' }}
        </Button>
      </div>
    </form>
  </Card>
</template>
