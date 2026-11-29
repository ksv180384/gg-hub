<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { shadowRosterApi, type MergeConflict } from '@/shared/api/shadowRosterApi';
import { getMainSiteOrigin } from '@/shared/lib/mainSiteOriginSsr';
import { Button, Input } from '@/shared/ui';
import ShadowConflictChoices from '@/entities/guild/ShadowConflictChoices.vue';

const props = defineProps<{ guildId: number; characterId: number }>();
const expires = ref<string | null>(null);
const url = ref('');
const conflicts = ref<Record<string, MergeConflict>>({});
const revision = ref('');
const choices = ref<Record<string, 'shadow' | 'target'>>({});
const busy = ref(false);
const ready = ref(false);
const error = ref('');
const copied = ref(false);
const canIssue = computed(() => ready.value && Object.keys(conflicts.value).every(key => choices.value[key]));

async function refresh() {
  ready.value = false;
  try {
    const info = await shadowRosterApi.link(props.guildId, props.characterId);
    expires.value = info.expires_at;
    conflicts.value = info.conflicts ?? {};
    revision.value = info.conflicts_version;
    choices.value = {};
    ready.value = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось загрузить ссылку.';
  }
}

onMounted(refresh);

async function change(action: 'issue' | 'revoke') {
  busy.value = true;
  error.value = '';
  copied.value = false;
  try {
    if (action === 'issue') {
      const result = await shadowRosterApi.issue(props.guildId, props.characterId, revision.value, choices.value);
      url.value = new URL(result.path, getMainSiteOrigin()).href;
      expires.value = result.expires_at;
    } else {
      await shadowRosterApi.revoke(props.guildId, props.characterId);
      url.value = '';
      expires.value = null;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Ошибка изменения ссылки.';
    await refresh();
  } finally {
    busy.value = false;
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value);
    copied.value = true;
  } catch {
    error.value = 'Выделите и скопируйте ссылку из поля.';
  }
}
</script>

<template>
  <section class="space-y-3 rounded-lg border p-4">
    <h3 class="font-semibold">Привязка к аккаунту</h3>
    <ShadowConflictChoices v-model="choices" :conflicts="conflicts" />
    <p v-if="expires" class="text-sm">Ссылка действует до {{ new Date(expires).toLocaleString('ru') }}.</p>
    <div v-if="url" class="flex flex-wrap items-center gap-2">
      <Input readonly :model-value="url" aria-label="Ссылка для игрока" class="max-w-lg" />
      <Button type="button" variant="outline" @click="copy">{{ copied ? 'Скопировано' : 'Копировать' }}</Button>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button type="button" size="sm" :disabled="busy || !canIssue" @click="change('issue')">
        {{ expires ? 'Выпустить новую ссылку' : 'Получить ссылку для привязки' }}
      </Button>
      <Button v-if="expires" type="button" size="sm" variant="outline" :disabled="busy" @click="change('revoke')">
        Отозвать
      </Button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </section>
</template>
