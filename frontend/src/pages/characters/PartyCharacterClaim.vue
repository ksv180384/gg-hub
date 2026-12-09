<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, RouterLink, useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { partyShadowApi, type PartyClaim } from '@/shared/api/partyShadowApi';
import { forgetShadowClaim, rememberShadowClaim } from '@/shared/lib/shadowClaimReturn';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/shared/ui';

const auth = useAuthStore();
const route = useRoute();
const claim = ref<PartyClaim | null>(null);
const busy = ref(true);
const error = ref('');
let request = 0;

async function load() {
  const current = ++request;
  const path = route.fullPath;
  const token = route.hash.slice(1);
  claim.value = null;
  error.value = '';
  busy.value = true;
  try {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Откройте полную ссылку от лидера КП.');
    const data = await partyShadowApi.preview(Number(route.params.characterId), token);
    if (current !== request) return;
    claim.value = data;
    if (auth.isAuthenticated || data.completed) forgetShadowClaim(path);
  } catch (e) {
    if (current === request) {
      error.value = e instanceof Error ? e.message : 'Не удалось открыть карточку.';
      forgetShadowClaim(path);
    }
  } finally {
    if (current === request) busy.value = false;
  }
}

onBeforeRouteLeave(async (to) => {
  if (auth.isAuthenticated || (to.name !== 'login' && to.name !== 'register')) return;
  const token = route.hash.slice(1);
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  try {
    const data = claim.value ?? await partyShadowApi.preview(Number(route.params.characterId), token);
    if (!data.completed) rememberShadowClaim(route.fullPath, data.expires_at);
  } catch {
    forgetShadowClaim(route.fullPath);
  }
});

async function confirm() {
  if (busy.value || !claim.value || claim.value.completed || !claim.value.version) return;
  busy.value = true;
  error.value = '';
  const current = request;
  try {
    const result = await partyShadowApi.confirm(Number(route.params.characterId), route.hash.slice(1), claim.value.version);
    if (current !== request) return;
    claim.value = result;
    forgetShadowClaim(route.fullPath);
    await auth.fetchUser();
  } catch (e) {
    if (current === request) error.value = e instanceof Error ? e.message : 'Не удалось подтвердить привязку.';
  } finally {
    if (current === request) busy.value = false;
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
      <CardTitle>Привязка персонажа КП</CardTitle>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="busy && !claim" role="status">Загружаем карточку…</p>
      <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
      <Button v-if="error" variant="outline" :disabled="busy" @click="load">
        Обновить карточку
      </Button>
      <template v-if="claim?.completed">
        <p>Персонаж привязан. Дата вступления и история выдач сохранены.</p>
        <RouterLink class="underline" :to="{ name: 'constant-party-show', params: { id: claim.party_id } }">
          Открыть состав КП
        </RouterLink>
      </template>
      <template v-else-if="claim">
        <h2 class="font-semibold">{{ claim.name }} · КП «{{ claim.party }}»</h2>
        <p>{{ claim.server }} · Ссылка до {{ new Date(claim.expires_at).toLocaleString('ru-RU') }}</p>
        <div v-if="!auth.isAuthenticated" class="flex flex-wrap gap-3">
          <RouterLink class="underline" :to="{ name: 'login' }">Войти</RouterLink>
          <RouterLink class="underline" :to="{ name: 'register' }">Зарегистрироваться</RouterLink>
        </div>
        <template v-else>
          <p>Аккаунт для привязки — <strong>{{ auth.user?.name }}</strong>.</p>
          <p v-if="claim.target_name">История карточки «{{ claim.name }}» будет доступна у персонажа «{{ claim.target_name }}».</p>
          <p v-else>Персонаж «{{ claim.name }}» появится в вашем аккаунте с историей участника КП.</p>
          <p>Дата вступления сохранится. После переноса истории карточка без аккаунта будет удалена.</p>
          <p v-if="claim.in_party">Ваша роль в КП сохранится.</p>
          <p v-if="claim.parties && claim.parties.length > 1">
            После привязки персонаж будет состоять во всех КП этой карточки: {{ claim.parties.map(group => group.name).join(', ') }}.
          </p>
          <Button :disabled="busy || !claim.version" @click="confirm">Подтвердить привязку</Button>
        </template>
      </template>
    </CardContent>
  </Card>
</template>
