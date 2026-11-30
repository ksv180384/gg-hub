<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Merge, Plus, Trash2 } from '@lucide/vue';
import {
  gamesApi,
  type Localization,
  type Server,
  type ServerMerge,
  type ServerMergePayload,
} from '@/shared/api/gamesApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { Button } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import { useAuthStore } from '@/stores/auth';
import ServerDetailsFields from './ServerDetailsFields.vue';
import ServerMergeForm from './ServerMergeForm.vue';
import ServerMergeProgress from './ServerMergeProgress.vue';

const props = defineProps<{
  gameId: number;
  localization: Localization;
  refreshGame: () => Promise<void>;
}>();
const auth = useAuthStore();
const canCreate = computed(() => auth.hasPermission('dobaliat-server'));
const canMerge = computed(() => auth.hasPermission('obieediniat-servera'));
const canDelete = computed(() => auth.hasPermission('udaliat-server'));
const servers = computed(() => props.localization.servers ?? []);
const available = computed(() => servers.value.filter(server => !server.is_merging));
const form = ref<'add' | 'merge' | null>(null);
const details = ref({ name: '', slug: '' });
const deleting = ref<Server | null>(null);
const merge = ref<ServerMerge | null>(null);
const busy = ref(false);
const checking = ref(false);
const error = ref('');
const statusError = ref('');
const running = computed(() => merge.value?.status === 'pending' || merge.value?.status === 'running');
const blocked = computed(() => running.value || merge.value?.status === 'failed');
const targetName = computed(() => servers.value.find(server => server.id === merge.value?.target_server_id)?.name);
let timer: ReturnType<typeof setTimeout>;
let disposed = false;

function openForm(next: 'add' | 'merge' | null) {
  error.value = '';
  details.value = { name: '', slug: '' };
  form.value = next;
}

function scheduleCheck() {
  clearTimeout(timer);
  if (running.value && !disposed) timer = setTimeout(() => void checkStatus(), 2000);
}

async function checkStatus() {
  if (checking.value || disposed) return;
  checking.value = true;
  try {
    const next = running.value && merge.value
      ? await gamesApi.getServerMerge(merge.value.id)
      : await gamesApi.getCurrentServerMerge(props.gameId, props.localization.id);
    if (disposed) return;
    merge.value = next;
    if (next?.status === 'completed' && servers.value.some(server => next.source_server_ids.includes(server.id))) {
      await props.refreshGame();
    }
    statusError.value = '';
  } catch (cause) {
    statusError.value = getErrorMessage(cause, { fallback: 'Не удалось обновить статус объединения' });
  } finally {
    checking.value = false;
    scheduleCheck();
  }
}

onMounted(() => {
  if (canMerge.value) void checkStatus();
});
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(timer);
});

async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await action();
  } catch (cause) {
    error.value = getErrorMessage(cause, { fallback: 'Не удалось выполнить операцию' });
  } finally {
    busy.value = false;
  }
}

async function saveServer() {
  await run(async () => {
    await gamesApi.createServer(props.gameId, props.localization.id, {
      name: details.value.name.trim(),
      slug: details.value.slug.trim(),
    });
    openForm(null);
    await props.refreshGame();
  });
}

async function deleteServer() {
  const server = deleting.value;
  if (!server) return;
  await run(async () => {
    await gamesApi.deleteServer(server.id);
    await props.refreshGame();
  });
  deleting.value = null;
}

async function startMerge(payload: ServerMergePayload) {
  await run(async () => {
    merge.value = await gamesApi.mergeServers(props.gameId, props.localization.id, payload);
    openForm(null);
    scheduleCheck();
    await props.refreshGame();
  });
}

async function resumeMerge() {
  const current = merge.value;
  if (!current?.can_resume) return;
  await run(async () => {
    merge.value = await gamesApi.resumeServerMerge(current.id);
    scheduleCheck();
    await props.refreshGame();
  });
}
</script>

<template>
  <div class="space-y-4">
    <ServerMergeProgress
      v-if="merge"
      :merge="merge"
      :target-name="targetName"
      :busy="busy"
      @resume="resumeMerge"
    />
    <div v-if="statusError" class="flex flex-wrap items-center gap-2">
      <p role="alert" class="text-sm text-destructive">{{ statusError }}</p>
      <Button size="sm" variant="outline" :disabled="checking" @click="checkStatus">Повторить</Button>
    </div>
    <ServerMergeForm
      v-if="form === 'merge' && !blocked"
      :localization-id="localization.id"
      :servers="available"
      :can-create="canCreate"
      :busy="busy"
      @submit="startMerge"
      @cancel="openForm(null)"
    />
    <form
      v-else-if="form === 'add' && !blocked"
      class="space-y-4 rounded-xl border bg-muted/20 p-4"
      @submit.prevent="saveServer"
    >
      <h4 class="font-semibold">Новый сервер</h4>
      <ServerDetailsFields v-model="details" :id-prefix="`add-${localization.id}`" />
      <div class="flex flex-wrap gap-2">
        <Button type="submit" :disabled="busy || !details.name.trim() || !details.slug.trim()">
          {{ busy ? 'Сохранение…' : 'Добавить' }}
        </Button>
        <Button variant="ghost" :disabled="busy" @click="openForm(null)">Отмена</Button>
      </div>
    </form>
    <div v-else-if="!blocked" class="flex flex-wrap gap-2">
      <Button v-if="canCreate" variant="outline" :disabled="busy" @click="openForm('add')">
        <Plus aria-hidden="true" />
        Добавить сервер
      </Button>
      <Button
        v-if="canMerge && available.length >= 2"
        variant="outlinePrimary"
        :disabled="busy || checking || Boolean(statusError)"
        @click="openForm('merge')"
      >
        <Merge aria-hidden="true" />
        Объединить серверы
      </Button>
    </div>
    <p v-if="error" role="alert" class="break-words text-sm text-destructive">{{ error }}</p>

    <ul v-if="!form && servers.length" class="divide-y rounded-lg border">
      <li v-for="server in servers" :key="server.id" class="flex items-center gap-3 px-3 py-2">
        <div class="min-w-0 flex-1">
          <p class="break-all text-sm font-medium">{{ server.name }}</p>
          <p class="break-all text-xs text-muted-foreground">{{ server.slug }}</p>
        </div>
        <span v-if="server.is_merging || !server.is_active" class="text-xs text-muted-foreground">
          {{ server.is_merging ? 'Объединяется' : 'Неактивен' }}
        </span>
        <Button
          v-if="canDelete"
          variant="ghost"
          size="icon"
          :aria-label="`Удалить сервер ${server.name}`"
          :disabled="busy || blocked || server.is_merging"
          @click="deleting = server"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </li>
    </ul>
    <p v-else-if="!form" class="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      В этой локализации пока нет серверов.
    </p>

    <ConfirmDialog
      :open="deleting !== null"
      :title="`Удалить сервер «${deleting?.name}»?`"
      :loading="busy"
      confirm-label="Удалить"
      @update:open="open => { if (!open) deleting = null; }"
      @confirm="deleteServer"
    />
  </div>
</template>
