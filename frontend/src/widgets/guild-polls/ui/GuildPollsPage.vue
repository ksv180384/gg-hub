<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Plus, Vote } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild, type GuildPollItem } from '@/shared/api/guildsApi';
import { useGuildPollsSocket } from '@/shared/lib/useGuildPollsSocket';
import { Button, Card, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';
import GuildPollCard from './GuildPollCard.vue';
import GuildPollEditor from './GuildPollEditor.vue';

const props = defineProps<{ guildId: number }>();
const siteContext = useSiteContextStore();
const auth = useAuthStore();
const guild = ref<Guild | null>(null);
const polls = ref<GuildPollItem[]>([]);
const permissions = computed(() => guild.value?.my_permission_slugs ?? []);
const canAdd = computed(() => permissions.value.includes('dobavliat-gollosovanie'));
const notFound = ref(false);
const loading = ref(true);
const listError = ref(false);
const settingsError = ref(false);
const busy = ref<Record<number, boolean>>({});
const voteErrors = ref<Record<number, string>>({});
const editor = ref<GuildPollItem | 'new' | null>(null);
const dateFormat = computed(() => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: auth.user?.timezone || undefined,
}));

type Status = 'all' | 'active' | 'closed';
const status = ref<Status>('all');
const activeCount = computed(() => polls.value.filter(poll => !poll.is_closed).length);
const filters = computed(() => [
  { id: 'all' as const, label: 'Все', count: polls.value.length },
  { id: 'active' as const, label: 'Активные', count: activeCount.value },
  { id: 'closed' as const, label: 'Завершённые', count: polls.value.length - activeCount.value },
]);
const visiblePolls = computed(() => polls.value
  .filter(poll => status.value === 'all' || poll.is_closed === (status.value === 'closed'))
  .sort((a, b) => Number(a.is_closed) - Number(b.is_closed)
    || (Date.parse(b.created_at ?? '') || 0) - (Date.parse(a.created_at ?? '') || 0)
    || b.id - a.id));

function unavailable(error: unknown) {
  const code = (error as ApiError)?.status;
  return code === 403 || code === 404;
}

async function loadGuild() {
  settingsError.value = false;
  try {
    guild.value = await guildsApi.getGuildForSettings(props.guildId);
  } catch (error) {
    if (unavailable(error)) notFound.value = true;
    else settingsError.value = true;
  }
}

async function loadPolls() {
  loading.value = true;
  listError.value = false;
  try {
    polls.value = await guildsApi.getGuildPolls(props.guildId);
  } catch (error) {
    if (unavailable(error)) notFound.value = true;
    else listError.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (!Number.isSafeInteger(props.guildId) || props.guildId <= 0) {
    notFound.value = true;
    return;
  }
  void loadGuild();
  void loadPolls();
});

// A late socket read must not undo a newer update or restore a deleted poll.
const versions = new Map<number, number>();
function nextVersion(id: number) {
  const value = (versions.get(id) ?? 0) + 1;
  versions.set(id, value);
  return value;
}

function replacePoll(poll: GuildPollItem) {
  nextVersion(poll.id);
  const index = polls.value.findIndex(item => item.id === poll.id);
  if (index === -1) polls.value.unshift(poll);
  else polls.value.splice(index, 1, poll);
  delete voteErrors.value[poll.id];
}

function removePoll(id: number) {
  nextVersion(id);
  polls.value = polls.value.filter(poll => poll.id !== id);
  if (editor.value && editor.value !== 'new' && editor.value.id === id) editor.value = null;
}

async function readPoll(id: number) {
  const version = nextVersion(id);
  try {
    const poll = await guildsApi.getGuildPoll(props.guildId, id);
    if (versions.get(id) === version) replacePoll(poll);
  } catch (error) {
    if (versions.get(id) !== version) return;
    if ((error as ApiError)?.status === 404) removePoll(id);
    else throw error;
  }
}

useGuildPollsSocket({
  guildIds: computed(() => guild.value && !loading.value && !listError.value && !notFound.value ? [props.guildId] : []),
  onChanged: ({ guildId, pollId }) => {
    if (guildId === props.guildId) void refreshResults(pollId);
  },
  onDeleted: ({ guildId, pollId }) => {
    if (guildId === props.guildId) removePoll(pollId);
  },
});

async function refreshResults(id: number) {
  try {
    await readPoll(id);
  } catch {
    voteErrors.value[id] = 'Не удалось обновить результаты голосования.';
  }
}

async function vote(poll: GuildPollItem, option: number | null, character: number) {
  if (busy.value[poll.id] || poll.is_closed) return;
  busy.value[poll.id] = true;
  delete voteErrors.value[poll.id];
  try {
    if (option === null) await guildsApi.withdrawGuildPollVote(props.guildId, poll.id, character);
    else await guildsApi.voteGuildPoll(props.guildId, poll.id, option, character);
    siteContext.triggerPollsRefresh();
    await refreshResults(poll.id);
  } catch (error) {
    voteErrors.value[poll.id] = error instanceof Error ? error.message : 'Не удалось отправить голос.';
  } finally {
    busy.value[poll.id] = false;
  }
}

function saved(poll: GuildPollItem) {
  if (editor.value === 'new' && status.value === 'closed') status.value = 'active';
  editor.value = null;
  replacePoll(poll);
  siteContext.triggerPollsRefresh();
}

const actions = {
  close: {
    title: 'Закрыть голосование?',
    description: 'Приём голосов завершится. Результаты останутся доступны участникам.',
    label: 'Закрыть голосование',
  },
  reset: {
    title: 'Сбросить голоса?',
    description: 'Все голоса будут удалены.',
    label: 'Сбросить',
  },
  delete: {
    title: 'Удалить голосование?',
    description: 'Вопрос, варианты ответа и все голоса будут удалены.',
    label: 'Удалить',
  },
};
type Action = keyof typeof actions;
const pending = ref<{ kind: Action; poll: GuildPollItem } | null>(null);
const actionBusy = ref(false);
const actionError = ref('');
function ask(kind: Action, poll: GuildPollItem) {
  actionError.value = '';
  pending.value = { kind, poll };
}

async function confirmAction() {
  if (!pending.value || actionBusy.value) return;
  const { kind, poll } = pending.value;
  actionBusy.value = true;
  actionError.value = '';
  try {
    if (kind === 'delete') {
      await guildsApi.deleteGuildPoll(props.guildId, poll.id);
      removePoll(poll.id);
    } else {
      const updated = kind === 'close'
        ? await guildsApi.closeGuildPoll(props.guildId, poll.id)
        : await guildsApi.resetGuildPoll(props.guildId, poll.id);
      replacePoll(updated);
    }
    pending.value = null;
    siteContext.triggerPollsRefresh();
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить голосование.';
  } finally {
    actionBusy.value = false;
  }
}
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <JournalFeed v-else aria-labelledby="guild-polls-title">
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h1 id="guild-polls-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Голосования</h1>
        <GuildIdentityLink v-if="guild" :guild="guild" />
      </div>
      <Button v-if="canAdd" @click="editor = 'new'">
        <Plus aria-hidden="true" />
        Создать голосование
      </Button>
    </header>
    <div v-if="settingsError" class="flex flex-wrap items-center gap-2 text-sm">
      <p role="alert">Не удалось загрузить персонажей и права гильдии.</p>
      <Button variant="outline" size="sm" @click="loadGuild">Повторить</Button>
    </div>
    <Card v-if="loading" role="status" class="space-y-4 rounded-2xl p-5 shadow-none">
      <span class="sr-only">Загрузка голосований…</span>
      <Skeleton class="h-5 w-2/3" />
      <Skeleton class="h-12 w-full" />
      <Skeleton class="h-12 w-full" />
    </Card>
    <Card v-else-if="listError" class="grid justify-items-center gap-3 rounded-2xl p-8 text-center shadow-none">
      <p role="alert">Не удалось загрузить голосования.</p>
      <Button variant="outline" size="sm" @click="loadPolls">Повторить</Button>
    </Card>
    <div v-else class="grid min-w-0 gap-4">
      <div v-if="polls.length" role="group" aria-label="Статус голосований" class="flex flex-wrap gap-1 border-b pb-3">
        <Button
          v-for="filter in filters"
          :key="filter.id"
          :variant="status === filter.id ? 'secondary' : 'ghost'"
          size="sm"
          :aria-pressed="status === filter.id"
          class="gap-1.5 rounded-lg px-2 sm:px-3"
          @click="status = filter.id"
        >
          {{ filter.label }}
          <span class="text-xs font-normal tabular-nums">{{ filter.count }}</span>
        </Button>
      </div>
      <GuildPollCard
        v-for="poll in visiblePolls"
        :key="poll.id"
        :poll="poll"
        :characters="guild?.my_characters ?? []"
        :permissions="permissions"
        :date-format="dateFormat"
        :busy="!!busy[poll.id]"
        :error="voteErrors[poll.id]"
        @edit="editor = $event"
        @close="ask('close', $event)"
        @reset="ask('reset', $event)"
        @delete="ask('delete', $event)"
        @vote="vote"
        @refresh="refreshResults($event.id)"
      />
      <Card v-if="!visiblePolls.length" class="grid justify-items-center gap-3 rounded-2xl px-4 py-10 text-center shadow-none">
        <Vote class="size-7 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">
          {{ !polls.length ? 'Пока нет голосований.' : status === 'active' ? 'Нет активных голосований.' : 'Нет завершённых голосований.' }}
        </p>
        <Button v-if="polls.length" variant="outline" size="sm" @click="status = 'all'">Показать все</Button>
      </Card>
    </div>
    <GuildPollEditor
      v-if="editor && guild"
      :guild="guild"
      :poll="editor === 'new' ? undefined : editor"
      @close="editor = null"
      @saved="saved"
    />
    <ConfirmDialog
      v-if="pending"
      open
      :title="actions[pending.kind].title"
      :confirm-label="actions[pending.kind].label"
      :confirm-variant="pending.kind === 'close' ? 'default' : 'destructive'"
      :loading="actionBusy"
      @update:open="!$event && (pending = null)"
      @confirm="confirmAction"
    >
      <template #description>
        <span class="block font-medium text-foreground wrap-anywhere">«{{ pending.poll.title }}»</span>
        <span class="mt-1 block">{{ actions[pending.kind].description }}</span>
        <span v-if="actionError" role="alert" class="mt-2 block text-destructive">{{ actionError }}</span>
      </template>
    </ConfirmDialog>
  </JournalFeed>
</template>
