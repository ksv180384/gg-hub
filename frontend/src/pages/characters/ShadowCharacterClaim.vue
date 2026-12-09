<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, RouterLink, useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '@/shared/ui';
import { shadowClaimsApi, type ShadowClaimFields, type ShadowClaimPreview } from '@/shared/api/shadowClaimsApi';
import type { ApiError } from '@/shared/api/errors';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { forgetShadowClaim, rememberShadowClaim } from '@/shared/lib/shadowClaimReturn';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const preview = ref<ShadowClaimPreview | null>(null);
const loading = ref(true);
const busy = ref(false);
const message = ref('');
const error = ref('');
const done = ref<{ guild_id: number; character_id: number } | null>(null);
const fields = reactive<ShadowClaimFields>({ name: '', game_class_ids: [], use_profile_avatar: false });
const id = computed(() => Number(route.params.characterId));
const token = computed(() => route.hash.slice(1));
let requestNumber = 0;
let operationId = '';

async function load() {
  const request = ++requestNumber;
  loading.value = true;
  preview.value = null;
  error.value = '';
  message.value = '';
  done.value = null;
  try {
    if (!/^[0-9a-f]{64}$/.test(token.value)) throw new Error('Откройте полную ссылку, полученную от офицера.');
    const data = await shadowClaimsApi.preview(id.value, token.value);
    if (request !== requestNumber) return;
    preview.value = data;
    Object.assign(fields, data.profile ?? { name: data.name, game_class_ids: [], use_profile_avatar: false });
    if (auth.isAuthenticated) forgetShadowClaim(route.fullPath);
  } catch (e) {
    if ((e as ApiError).status === 410) forgetShadowClaim(route.fullPath);
    if (request === requestNumber) error.value = getErrorMessage(e, { fallback: 'Не удалось открыть карточку.' });
  } finally {
    if (request === requestNumber) loading.value = false;
  }
}

onBeforeRouteLeave(async (to) => {
  if (auth.isAuthenticated || (to.name !== 'login' && to.name !== 'register')) return;
  if (!/^[0-9a-f]{64}$/.test(token.value)) return;
  try {
    const data = preview.value ?? await shadowClaimsApi.preview(id.value, token.value);
    rememberShadowClaim(route.fullPath, data.expires_at);
  } catch {
    // A revoked or expired link still lets the visitor open the login page.
  }
});

async function submit(confirm: boolean) {
  if (!preview.value?.version || busy.value) return;
  busy.value = true;
  error.value = '';
  message.value = '';
  try {
    if (confirm) {
      if (!operationId) {
        operationId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
      }
      done.value = await shadowClaimsApi.confirm(id.value, token.value, preview.value.version, fields, operationId);
      forgetShadowClaim(route.fullPath);
      await auth.fetchUser();
    } else {
      await shadowClaimsApi.save(id.value, token.value, preview.value.version, fields);
      message.value = 'Черновик сохранён. Вы можете вернуться по этой ссылке.';
    }
  } catch (e) {
    error.value = getErrorMessage(e, { fallback: 'Не удалось сохранить данные.' });
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  await auth.fetchUser();
  await load();
});

watch(() => route.fullPath, load);
</script>

<template>
  <Card class="mx-auto my-6 max-w-xl">
    <CardHeader>
      <CardTitle>Привязка персонажа</CardTitle>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="loading">Загружаем карточку…</p>
      <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
      <Button v-if="error" variant="outline" :disabled="busy || loading" @click="load">
        Обновить предпросмотр
      </Button>

      <template v-if="done">
        <p>Персонаж привязан к вашему аккаунту. История сохранена.</p>
        <RouterLink
          class="underline"
          :to="{ name: 'guild-roster-member', params: { id: done.guild_id, characterId: done.character_id } }"
        >
          Открыть карточку в составе
        </RouterLink>
      </template>
      <template v-else-if="preview">
        <div>
          <h2 class="text-lg font-semibold">{{ preview.name }} · {{ preview.guild }}</h2>
          <p class="text-sm text-muted-foreground">
            {{ preview.game }} · {{ preview.localization }} · {{ preview.server }}
          </p>
        </div>
        <p class="text-sm">Ссылка действует до {{ new Date(preview.expires_at).toLocaleString('ru-RU') }}.</p>
        <div v-if="!auth.isAuthenticated" class="flex flex-wrap gap-2">
          <p v-if="preview.personal" class="w-full text-sm">Войдите в аккаунт владельца персонажа, чтобы подтвердить запрос.</p>
          <Button @click="router.push({ name: 'login' })">Войти</Button>
          <Button v-if="!preview.personal" variant="outline" @click="router.push({ name: 'register' })">Зарегистрироваться</Button>
        </div>
        <p v-else-if="preview.blocked" role="alert">{{ preview.blocked }}</p>
        <form v-else-if="preview.version" class="space-y-4" @submit.prevent="submit(true)">
          <p>Аккаунт для привязки — <strong>{{ auth.user?.name }}</strong>.</p>
          <div v-if="preview.existing_character">
            История будет связана с вашим персонажем <strong>{{ preview.existing_character.name }}</strong>.
            <p v-if="preview.existing_character.classes.length" class="text-sm">
              Классы вашего персонажа — {{ preview.existing_character.classes.join(', ') }}
            </p>
            <p v-if="preview.existing_character.dkp !== null" class="text-sm">
              Текущий баланс аккаунта в гильдии — {{ preview.existing_character.dkp }} ДКП
            </p>
          </div>
          <p>Дата вступления в гильдию сохранится. После переноса истории карточка без аккаунта будет удалена.</p>
          <div v-if="preview.summary" class="rounded-md border p-3 text-sm">
            <p v-if="preview.summary.joined_at">
              В составе с {{ new Date(preview.summary.joined_at).toLocaleDateString('ru-RU') }}
            </p>
            <p>Посещения событий — {{ preview.summary.visits }}</p>
            <p v-for="group in preview.summary.parties ?? (preview.summary.party ? [preview.summary.party] : [])" :key="group.id">
              Персонаж состоит в КП «{{ group.name }}».
            </p>
            <p>Места в рейдах — {{ preview.summary.raids }}</p>
            <p>Выдачи из банка — {{ preview.summary.grants }}</p>
            <p v-if="preview.summary.dkp !== null">Баланс ДКП участника — {{ preview.summary.dkp }}</p>
          </div>
          <template v-if="!preview.existing_character">
            <div v-if="!preview.name">
              <Label for="shadow-name">Ник персонажа</Label>
              <Input id="shadow-name" v-model="fields.name" required maxlength="255" />
            </div>
            <fieldset v-if="preview.classes?.length" class="space-y-2">
              <legend class="font-medium">Классы персонажа (до {{ preview.max_classes }})</legend>
              <label v-for="item in preview.classes" :key="item.id" class="flex items-center gap-2">
                <input
                  v-model="fields.game_class_ids"
                  type="checkbox"
                  :value="item.id"
                  :disabled="!fields.game_class_ids.includes(item.id) && fields.game_class_ids.length >= (preview.max_classes ?? 1)"
                />
                {{ item.name_ru || item.name }}
              </label>
            </fieldset>
            <label class="flex items-center gap-2">
              <input v-model="fields.use_profile_avatar" type="checkbox" />
              Использовать аватар аккаунта
            </label>
          </template>
          <p v-if="message" role="status" class="text-sm">{{ message }}</p>
          <div class="flex flex-wrap gap-2">
            <Button type="submit" :disabled="busy">Подтвердить персонажа</Button>
            <Button
              v-if="!preview.existing_character"
              type="button"
              variant="outline"
              :disabled="busy"
              @click="submit(false)"
            >
              Сохранить черновик
            </Button>
          </div>
        </form>
      </template>
    </CardContent>
  </Card>
</template>
