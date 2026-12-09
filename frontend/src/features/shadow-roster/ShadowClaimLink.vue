<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Copy, Link2, Search } from '@lucide/vue';
import { shadowRosterApi, type ClaimTarget, type MergeConflict } from '@/shared/api/shadowRosterApi';
import { getMainSiteOrigin } from '@/shared/lib/mainSiteOriginSsr';
import { Button, Input } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import ShadowConflictChoices from '@/entities/guild/ShadowConflictChoices.vue';
import GuildClaimTargetPicker from './GuildClaimTargetPicker.vue';

const props = defineProps<{
  guildId: number;
  characterId: number;
  shadowName: string;
}>();
type ClaimMode = 'link' | 'name';
const mode = ref<ClaimMode>('link');
const dialogOpen = ref(false);
const selected = ref<ClaimTarget | null>(null);
const recipient = ref<string | null>(null);
const expires = ref<string | null>(null);
const url = ref('');
const conflicts = ref<Record<string, MergeConflict>>({});
const revision = ref('');
const choices = ref<Record<string, 'shadow' | 'target'>>({});
const busy = ref(false);
const ready = ref(false);
const error = ref('');
const copied = ref(false);
const hasCopyableLink = computed(() => mode.value === 'link' && ready.value && Boolean(url.value));
const canIssue = computed(() => ready.value && (mode.value === 'link' || selected.value !== null)
  && Object.keys(conflicts.value).every(key => choices.value[key]));
const issueLabel = computed(() => {
  if (mode.value === 'name') return 'Отправить запрос владельцу';
  return hasCopyableLink.value ? 'Заменить ссылку' : 'Сгенерировать ссылку';
});
let reviewNumber = 0;

async function refresh() {
  const request = ++reviewNumber;
  ready.value = false;
  conflicts.value = {};
  choices.value = {};
  try {
    const info = await shadowRosterApi.link(props.guildId, props.characterId, selected.value?.id);
    if (request !== reviewNumber) return;
    if (info.expires_at !== expires.value || info.requested_character_name) url.value = '';
    expires.value = info.expires_at;
    recipient.value = info.requested_character_name;
    conflicts.value = mode.value === 'name' && !selected.value ? {} : info.conflicts ?? {};
    revision.value = info.conflicts_version;
    ready.value = true;
  } catch (e) {
    if (request === reviewNumber) error.value = e instanceof Error ? e.message : 'Не удалось загрузить данные привязки.';
  }
}

function reloadReview() {
  error.value = '';
  void refresh();
}

watch(selected, () => {
  if (dialogOpen.value) reloadReview();
});

function openDialog(nextMode: ClaimMode) {
  mode.value = nextMode;
  dialogOpen.value = true;
  copied.value = false;
  reloadReview();
}

function closeDialog() {
  if (busy.value) return;
  ++reviewNumber;
  dialogOpen.value = false;
  selected.value = null;
}

async function change(action: 'issue' | 'revoke') {
  if (busy.value || (action === 'issue' && !canIssue.value)) return;
  busy.value = true;
  error.value = '';
  copied.value = false;
  try {
    if (action === 'issue') {
      const result = await shadowRosterApi.issue(
        props.guildId, props.characterId, revision.value, choices.value, selected.value?.id,
      );
      url.value = result.path ? new URL(result.path, getMainSiteOrigin()).href : '';
      expires.value = result.expires_at;
      recipient.value = selected.value?.name ?? null;
    } else {
      await shadowRosterApi.revoke(props.guildId, props.characterId);
      url.value = '';
      expires.value = null;
      recipient.value = null;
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
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3">
    <h3 class="text-sm font-medium">Привязка к аккаунту</h3>
    <div
      role="group"
      aria-label="Способ привязки"
      class="grid w-full grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-2 sm:flex sm:w-auto"
    >
      <Button
        variant="outline"
        class="h-auto min-h-11 gap-1.5 rounded-lg px-2 whitespace-normal sm:gap-2 sm:px-4"
        aria-haspopup="dialog"
        @click="openDialog('link')"
      >
        <Link2 aria-hidden="true" />
        По ссылке
      </Button>
      <Button
        class="h-auto min-h-11 gap-1.5 rounded-lg px-2 whitespace-normal sm:gap-2 sm:px-4"
        aria-haspopup="dialog"
        @click="openDialog('name')"
      >
        <Search aria-hidden="true" />
        Выбрать по нику
      </Button>
    </div>
  </div>

  <TitledModal
    :open="dialogOpen"
    :title="mode === 'name' ? 'Привязка по нику' : 'Привязка по ссылке'"
    :subtitle="shadowName"
    :busy="busy"
    @close="closeDialog"
  >
    <div class="grid gap-4">
      <GuildClaimTargetPicker
        v-if="mode === 'name'"
        v-model="selected"
        :guild-id="guildId"
        :character-id="characterId"
        :disabled="busy"
      />
      <p v-else class="text-sm text-muted-foreground">
        Передайте ссылку игроку, чтобы он подтвердил привязку. Ссылка действует 24 часа.
      </p>
      <p v-if="selected" class="text-sm">
        После подтверждения владельцем история и дата вступления из карточки «{{ shadowName }}»
        перейдут персонажу «{{ selected.name }}».
      </p>
      <ShadowConflictChoices v-model="choices" :conflicts="conflicts" />
      <p v-if="ready && expires" role="status" class="rounded-lg bg-muted px-3 py-2 text-sm wrap-anywhere">
        <template v-if="recipient">Запрос отправлен владельцу персонажа «{{ recipient }}». Действует до</template>
        <template v-else>Ссылка действует до</template>
        {{ new Date(expires).toLocaleString('ru-RU') }}.
        <span v-if="mode === 'link' && !hasCopyableLink" class="block">
          {{ recipient ? 'При генерации ссылки запрос владельцу будет отозван.' : 'При генерации новой ссылки прежняя перестанет действовать.' }}
        </span>
      </p>
      <div v-if="hasCopyableLink" class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Input readonly :model-value="url" aria-label="Ссылка для игрока" @focus="($event.target as HTMLInputElement).select()" />
        <Button type="button" @click="copy">
          <Copy aria-hidden="true" />
          {{ copied ? 'Скопировано' : 'Копировать' }}
        </Button>
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button v-if="error && !ready" variant="outline" class="justify-self-start" :disabled="busy" @click="reloadReview">
        Обновить данные
      </Button>
    </div>
    <template #footer>
      <Button v-if="ready && expires" type="button" variant="ghost" class="mr-auto" :disabled="busy" @click="change('revoke')">
        Отозвать
      </Button>
      <Button
        type="button"
        :variant="hasCopyableLink ? 'outline' : 'default'"
        :disabled="busy || !canIssue"
        @click="change('issue')"
      >
        {{ issueLabel }}
      </Button>
    </template>
  </TitledModal>
</template>
