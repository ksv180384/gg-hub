<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Inbox, RefreshCw } from '@lucide/vue';
import { guildsApi, type GuildApplicationItem } from '@/shared/api/guildsApi';
import type { ApiError } from '@/shared/api/errors';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import ApplicationAnswers from '@/pages/applications/ApplicationAnswers.vue';
import ApplicationSummary from '@/pages/applications/ApplicationSummary.vue';
import PersonalApplicationActions from '@/pages/applications/PersonalApplicationActions.vue';
import ApplicationComments from '../ApplicationComments.vue';

const router = useRouter();
const route = useRoute();
const previous = String(router.options.history.state.back ?? '');
const historyLink = previous.split(/[?#]/, 1)[0] === '/applications' ? previous : { name: 'user-applications' };
const guildId = computed(() => Number(route.params.id));
const applicationId = computed(() => Number(route.params.applicationId));
const application = ref<GuildApplicationItem | null>(null);
const loading = ref(true);
const failed = ref(false);
const retry = ref(0);

watch([guildId, applicationId, retry], async ([guild, id], _, onCleanup) => {
  let current = true;
  onCleanup(() => {
    current = false;
  });
  application.value = null;
  failed.value = false;
  loading.value = Number.isSafeInteger(guild) && guild > 0 && Number.isSafeInteger(id) && id > 0;
  if (!loading.value) return;

  try {
    const entry = await guildsApi.getMyGuildApplication(guild, id);
    if (current && entry?.id === id && entry.guild_id === guild) application.value = entry;
  } catch (cause) {
    const status = (cause as ApiError)?.status;
    if (current) failed.value = status !== 404 && status !== 403;
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: typeof window !== 'undefined' });

function applyDecision(updated: GuildApplicationItem) {
  const entry = application.value;
  if (!entry || entry.id !== updated.id || entry.guild_id !== updated.guild_id) return;
  application.value = {
    ...entry,
    status: updated.status,
    kind: updated.kind ?? entry.kind,
    reviewed_at: updated.reviewed_at,
  };
}
</script>

<template>
  <JournalFeed aria-label="Подробности вступления в гильдию">
    <RouterLink
      :to="historyLink"
      class="inline-flex min-h-10 items-center gap-2 justify-self-start rounded-md text-sm text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      Мои заявки и приглашения
    </RouterLink>

    <Card v-if="loading" role="status" class="grid gap-5 rounded-2xl p-5 shadow-none sm:p-7">
      <span class="sr-only">Загрузка записи…</span>
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-8 w-3/5" />
      <Skeleton class="h-16 w-full" />
    </Card>
    <Card v-else-if="!application" class="grid justify-items-center gap-4 rounded-2xl px-5 py-12 text-center shadow-none">
      <Inbox class="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 role="alert" class="text-lg font-semibold">
        {{ failed ? 'Не удалось загрузить запись' : 'Запись не найдена' }}
      </h1>
      <Button v-if="failed" variant="outline" class="min-h-11" @click="retry++">
        <RefreshCw aria-hidden="true" />
        Повторить
      </Button>
    </Card>
    <template v-else>
      <ApplicationSummary :application="application">
        <PersonalApplicationActions
          v-if="application.status === 'pending' || application.status === 'invitation'"
          :key="application.id"
          :application="application"
          @decided="applyDecision"
        />
      </ApplicationSummary>

      <ApplicationAnswers :application="application" />
      <Card class="min-w-0 rounded-2xl px-5 py-5 shadow-none sm:px-7">
        <ApplicationComments
          :key="application.id"
          :guild-id="guildId"
          :application-id="applicationId"
          standalone
        />
      </Card>
    </template>
  </JournalFeed>
</template>
