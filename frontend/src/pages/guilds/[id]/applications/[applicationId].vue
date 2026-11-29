<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, RefreshCw } from '@lucide/vue';
import ApplicationAnswers from '@/pages/applications/ApplicationAnswers.vue';
import ApplicationSummary from '@/pages/applications/ApplicationSummary.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type GuildApplicationItem } from '@/shared/api/guildsApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import ApplicationComments from './ApplicationComments.vue';
import GuildApplicationReview from './GuildApplicationReview.vue';

const route = useRoute();
const router = useRouter();
const guildId = computed(() => Number(route.params.id));
const applicationId = computed(() => Number(route.params.applicationId));
const listLink = computed(() => {
  const fallback = { name: 'guild-applications', params: { id: guildId.value } };
  const previous = String(router.options.history.state.back ?? '');
  return previous.split(/[?#]/, 1)[0] === router.resolve(fallback).path ? previous : fallback;
});

const application = ref<GuildApplicationItem | null>(null);
const permissions = ref<string[]>([]);
const loading = ref(true);
const notFound = ref(false);
const retry = ref(0);

watch([guildId, applicationId, retry], async ([guild, id], _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  application.value = null;
  permissions.value = [];
  notFound.value = ![guild, id].every(value => Number.isSafeInteger(value) && value > 0);
  loading.value = !notFound.value;
  if (!loading.value) return;

  try {
    const [entry, settings] = await Promise.all([
      guildsApi.getGuildApplication(guild, id),
      guildsApi.getGuildForSettings(guild).catch(() => null),
    ]);
    if (!current) return;
    if (entry?.id !== id || entry.guild_id !== guild) {
      notFound.value = true;
      return;
    }
    application.value = entry;
    permissions.value = settings?.my_permission_slugs ?? [];
  } catch (cause) {
    if (!current) return;
    const status = (cause as ApiError).status;
    if (status === 403) await router.replace(listLink.value);
    else notFound.value = status === 404;
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: typeof window !== 'undefined' });

function updateEntry(entry: GuildApplicationItem) {
  if (entry.guild_id === guildId.value && entry.id === applicationId.value) application.value = entry;
}
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <JournalFeed v-else aria-label="Запись гильдии">
    <RouterLink
      :to="listLink"
      class="inline-flex min-h-10 items-center gap-2 justify-self-start rounded-md text-sm text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      Заявки и приглашения
    </RouterLink>

    <Card v-if="loading" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none sm:p-7">
      <span class="sr-only">Загрузка записи…</span>
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-8 w-2/5" />
      <Skeleton class="h-16 w-full" />
    </Card>
    <Card v-else-if="!application" class="grid justify-items-center gap-4 rounded-2xl px-5 py-12 text-center shadow-none">
      <h1 role="alert" class="text-lg font-semibold">Не удалось загрузить запись</h1>
      <Button variant="outline" @click="retry++">
        <RefreshCw aria-hidden="true" />
        Повторить
      </Button>
    </Card>
    <template v-else>
      <ApplicationSummary :application="application" guild-view>
        <GuildApplicationReview
          :key="application.id"
          :application="application"
          :can-review="permissions.includes('podtverzdenie-ili-otklonenie-zaiavok')"
          :can-link="permissions.includes('link-shadow-members')"
          @updated="updateEntry"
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
