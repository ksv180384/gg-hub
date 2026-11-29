<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ArrowUpRight, Inbox, RefreshCw } from '@lucide/vue';
import { CharacterClassBadge } from '@/entities/character';
import { guildsApi, type GuildApplicationItem } from '@/shared/api/guildsApi';
import type { ApiError } from '@/shared/api/errors';
import { formatDateTimeFull } from '@/shared/lib/relativeTime';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useAuthStore } from '@/stores/auth';
import { applicationKind } from '@/pages/applications/applicationKind';
import ApplicationAnswers from '@/pages/applications/ApplicationAnswers.vue';
import ApplicationStatusBadge from '@/pages/applications/ApplicationStatusBadge.vue';
import PersonalApplicationActions from '@/pages/applications/PersonalApplicationActions.vue';
import ApplicationComments from '../ApplicationComments.vue';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();
const previous = String(router.options.history.state.back ?? '');
const historyLink = previous.split(/[?#]/, 1)[0] === '/applications' ? previous : { name: 'user-applications' };
const guildId = computed(() => Number(route.params.id));
const applicationId = computed(() => Number(route.params.applicationId));
const application = ref<GuildApplicationItem | null>(null);
const loading = ref(true);
const failed = ref(false);
const retry = ref(0);

const dates = computed(() => [
  { label: 'Дата создания', iso: application.value?.created_at },
  { label: 'Дата решения', iso: application.value?.reviewed_at },
].map(item => ({
  ...item,
  text: formatDateTimeFull(item.iso, auth.user?.timezone ?? undefined),
})).filter(item => item.text));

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
      <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
        <header class="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7 sm:py-6">
          <div class="flex min-w-0 items-center gap-3 sm:gap-4">
            <span
              class="grid size-11 shrink-0 place-items-center rounded-xl border sm:size-14"
              :class="application.kind === 'invitation'
                ? 'border-sky-500/20 bg-sky-500/10 text-sky-800 dark:text-sky-300'
                : 'bg-muted/50 text-muted-foreground'"
            >
              <component :is="applicationKind(application).icon" class="size-5 sm:size-6" aria-hidden="true" />
            </span>
            <div class="grid min-w-0 gap-1">
              <p class="text-sm text-muted-foreground">{{ applicationKind(application).label }}</p>
              <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
                <RouterLink
                  :to="{ name: 'guild-info', params: { id: guildId } }"
                  class="group rounded hover:underline"
                  title="О гильдии"
                >
                  {{ application.guild?.name || `Гильдия #${guildId}` }}
                  <ArrowUpRight class="inline size-4 align-middle text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                </RouterLink>
              </h1>
            </div>
          </div>
          <div role="status">
            <ApplicationStatusBadge :application="application" />
          </div>
        </header>

        <dl class="facts grid gap-x-6 gap-y-4 border-t bg-muted/25 px-5 py-5 text-sm sm:px-7">
          <div class="grid min-w-0 content-start gap-1">
            <dt>Ваш персонаж</dt>
            <dd class="font-semibold wrap-anywhere">
              {{ application.character?.name || `Персонаж #${application.character_id}` }}
            </dd>
            <dd v-if="application.character?.game_classes?.length" class="mt-1 flex flex-wrap gap-2">
              <CharacterClassBadge
                v-for="gameClass in application.character.game_classes"
                :key="gameClass.id"
                :game-class="gameClass"
              />
            </dd>
          </div>
          <div v-if="application.character?.game?.name">
            <dt>Игра</dt>
            <dd>{{ application.character.game.name }}</dd>
          </div>
          <div v-if="application.invited_by_character?.name">
            <dt>Приглашение от</dt>
            <dd>{{ application.invited_by_character.name }}</dd>
          </div>
          <div v-if="application.status === 'revoked' && application.revoked_by_character?.name">
            <dt>Отозвал приглашение</dt>
            <dd>{{ application.revoked_by_character.name }}</dd>
          </div>
          <div v-for="date in dates" :key="date.label">
            <dt>{{ date.label }}</dt>
            <dd>
              <time :datetime="date.iso ?? undefined">{{ date.text }}</time>
            </dd>
          </div>
        </dl>
        <PersonalApplicationActions
          v-if="application.status === 'pending' || application.status === 'invitation'"
          :key="application.id"
          :application="application"
          @decided="applyDecision"
        />
      </Card>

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

<style scoped>
.facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
}

.facts dt {
  margin-bottom: 0.25rem;
  font-size: 0.75rem;
  color: var(--muted-foreground);
}

.facts dd {
  overflow-wrap: anywhere;
}
</style>
