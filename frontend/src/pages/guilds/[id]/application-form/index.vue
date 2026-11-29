<script setup lang="ts">
import { computed, onServerPrefetch, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ArrowLeft, ArrowRight, Check, Gamepad2, LockKeyhole, LogIn, Server } from '@lucide/vue';
import ShadowAdmissionPicker from '@/features/shadow-roster/ShadowAdmissionPicker.vue';
import GuildRecruitmentStatus from '@/entities/guild/GuildRecruitmentStatus.vue';
import { Avatar, Button, Card, Label, Select, Skeleton, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { applyPageSeo, getSiteOrigin } from '@/shared/lib/usePageSeo';
import { guildsApi, type GuildApplicationFormData } from '@/shared/api/guildsApi';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import { useAuthStore } from '@/stores/auth';
import { useSsrPageDataStore } from '@/stores/ssrPageData';
import ApplicationQuestion from './ApplicationQuestion.vue';
import { validAnswer } from './answers';

const route = useRoute();
const auth = useAuthStore();
const ssrPageData = useSsrPageDataStore();
const guildId = computed(() => Number(route.params.id));
const guildInfoLink = computed(() => ({ name: 'guild-info', params: { id: guildId.value } }));

const siteOrigin = getSiteOrigin();
let cleanupSeo: (() => void) | null = null;

const initialForm = ssrPageData.guildApplicationForm;
const formData = ref<GuildApplicationFormData | null>(initialForm?.id === guildId.value ? initialForm : null);
const loading = ref(!formData.value);
const loadError = ref('');
const notFound = ref(false);
const characters = ref<Character[]>([]);
const charactersLoading = ref(false);
const characterError = ref('');
const selectedCharacterId = ref('');
const shadowCharacterId = ref<number | null>(null);
const answers = ref<Record<number, string>>({});
const submitting = ref(false);
const success = ref(false);
const submitError = ref('');

const characterOptions = computed(() =>
  characters.value.map(character => ({ value: String(character.id), label: character.name })),
);
const disabled = computed(() => !auth.isAuthenticated || submitting.value || success.value);
const canSubmit = computed(() =>
  !disabled.value && formData.value?.is_recruiting &&
  characters.value.some(character => String(character.id) === selectedCharacterId.value) &&
  formData.value.application_form_fields.every(field => validAnswer(field, answers.value[field.id])),
);
const logoUrl = computed(() => storageImageUrl(formData.value?.logo_card_url || formData.value?.logo_url));

async function loadForm() {
  const id = guildId.value;
  if (formData.value?.id === id) return;
  formData.value = null;
  answers.value = {};
  success.value = false;
  submitting.value = false;
  submitError.value = '';
  notFound.value = false;
  loadError.value = '';
  loading.value = true;
  try {
    if (!Number.isSafeInteger(id) || id <= 0) {
      notFound.value = true;
      return;
    }
    const data = await guildsApi.getGuildApplicationForm(id);
    if (guildId.value !== id) return;
    formData.value = data;
    ssrPageData.setGuildApplicationForm(data);
  } catch (cause) {
    if (guildId.value !== id) return;
    const err = cause as Error & { status?: number };
    notFound.value = err.status === 404;
    loadError.value = err.message || 'Не удалось загрузить форму заявки.';
  } finally {
    if (Object.is(guildId.value, id)) loading.value = false;
  }
}

watch(guildId, loadForm, { immediate: typeof window !== 'undefined' });
onServerPrefetch(loadForm);

let characterRequest = 0;
async function loadCharacters() {
  const request = ++characterRequest;
  characters.value = [];
  selectedCharacterId.value = '';
  shadowCharacterId.value = null;
  characterError.value = '';
  charactersLoading.value = false;

  const data = formData.value;
  if (!auth.isAuthenticated || !data?.is_recruiting || !data.game?.id) return;
  charactersLoading.value = true;
  try {
    const list = await charactersApi.getCharacters(data.game.id);
    if (request !== characterRequest) return;
    const serverId = data.server?.id;
    characters.value = list.filter(character =>
      !character.guild && (serverId == null || character.server_id === serverId),
    );
    const first = characters.value[0];
    if (first) selectedCharacterId.value = String(first.id);
  } catch {
    if (request === characterRequest) characterError.value = 'Не удалось загрузить персонажей.';
  } finally {
    if (request === characterRequest) charactersLoading.value = false;
  }
}

watch([formData, () => auth.user?.id], loadCharacters, { immediate: typeof window !== 'undefined' });

watch(
  () => [formData.value?.name, formData.value?.game?.name, formData.value?.server?.name, formData.value?.logo_url, formData.value?.logo_card_url] as const,
  ([guildNameRaw, gameNameRaw, serverNameRaw]) => {
    if (typeof window === 'undefined') return;

    cleanupSeo?.();
    cleanupSeo = null;

    const guildName = (guildNameRaw ?? '').trim();
    if (!guildName) return;

    const gameName = (gameNameRaw ?? '').trim();
    const serverName = (serverNameRaw ?? '').trim();

    const titleGame = gameName ? ` — ${gameName}` : '';
    const title = `Заявка в гильдию ${guildName}${titleGame} — gg-hub`;

    const descriptionParts = [
      `Подать заявку в гильдию «${guildName}» на gg-hub.`,
      gameName ? `Игра: ${gameName}.` : '',
      serverName ? `Сервер: ${serverName}.` : '',
      'Заполните анкету и отправьте заявку руководству гильдии.',
    ].filter(Boolean);
    const description = descriptionParts.join(' ');

    const keywordsParts = [
      `заявка в гильдию ${guildName}`,
      gameName ? `заявка в гильдию ${gameName}` : '',
      serverName ? `гильдия ${serverName}` : '',
      'анкета в гильдию',
      'вступить в гильдию',
      'каталог гильдий',
      'gg-hub',
    ]
      .map((s) => s?.trim())
      .filter((s): s is string => !!s);
    const keywords = [...new Set(keywordsParts)].join(', ');

    const canonicalUrl = `${siteOrigin}/guilds/${guildId.value}/application-form`;
    const ogImageUrlRaw = formData.value?.logo_card_url ?? formData.value?.logo_url ?? null;
    const ogImageUrl = ogImageUrlRaw ? storageImageUrl(ogImageUrlRaw) : undefined;

    cleanupSeo = applyPageSeo({
      title,
      description,
      keywords,
      canonicalUrl,
      ogType: 'website',
      ogImageUrl,
    });
  },
  { immediate: true },
);


async function submit() {
  const data = formData.value;
  if (!data || !canSubmit.value) return;
  submitting.value = true;
  submitError.value = '';
  try {
    await guildsApi.submitGuildApplication(data.id, {
      character_id: Number(selectedCharacterId.value),
      shadow_character_id: shadowCharacterId.value,
      form_data: Object.fromEntries(data.application_form_fields.map(field => [field.id, answers.value[field.id] ?? ''])),
    });
    if (formData.value === data) success.value = true;
  } catch (cause) {
    if (formData.value === data) {
      submitError.value = cause instanceof Error ? cause.message : 'Не удалось отправить заявку.';
    }
  } finally {
    if (formData.value === data) submitting.value = false;
  }
}
</script>

<template>
  <JournalFeed aria-labelledby="application-title" class="application-page">
    <header class="grid justify-items-start gap-3">
      <RouterLink
        :to="guildInfoLink"
        class="inline-flex min-h-9 items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        О гильдии
      </RouterLink>
      <h1 id="application-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Заявка в гильдию</h1>
    </header>

    <Card v-if="loading" role="status" class="grid gap-4 rounded-2xl p-5 shadow-none sm:p-7">
      <span class="sr-only">Загрузка анкеты</span>
      <Skeleton class="h-6 w-40" />
      <Skeleton class="h-11 w-full" />
      <Skeleton class="h-11 w-3/4" />
    </Card>
    <Card v-else-if="!formData" class="grid justify-items-start gap-4 rounded-2xl p-5 shadow-none sm:p-7">
      <p role="alert">{{ notFound ? 'Гильдия не найдена.' : loadError }}</p>
      <div class="flex flex-wrap gap-2">
        <Button v-if="!notFound" variant="outline" @click="loadForm">Повторить</Button>
        <Button as-child variant="outline">
          <RouterLink :to="{ name: 'guilds' }">К списку гильдий</RouterLink>
        </Button>
      </div>
    </Card>

    <div v-else class="application-layout">
      <aside class="guild-summary min-w-0" aria-label="Гильдия">
        <Card class="overflow-hidden rounded-2xl shadow-none">
          <div class="flex items-center gap-3 p-5">
            <Avatar
              :src="logoUrl"
              alt=""
              :fallback="formData.name.trim().charAt(0).toUpperCase()"
              class="size-16 rounded-xl border bg-muted [&>span]:rounded-none [&>span]:text-2xl"
              aria-hidden="true"
            />
            <div class="grid min-w-0 gap-1">
              <GuildRecruitmentStatus :recruiting="formData.is_recruiting" />
              <h2 class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">{{ formData.name }}</h2>
            </div>
          </div>
          <dl v-if="formData.game || formData.server" class="guild-details grid gap-3 border-t bg-muted/20 px-5 py-4">
            <div v-if="formData.game" class="min-w-0">
              <dt class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Gamepad2 class="size-3.5" aria-hidden="true" />
                Игра
              </dt>
              <dd class="mt-1 text-sm font-medium wrap-anywhere">{{ formData.game.name }}</dd>
            </div>
            <div v-if="formData.server" class="min-w-0">
              <dt class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Server class="size-3.5" aria-hidden="true" />
                Сервер
              </dt>
              <dd class="mt-1 text-sm font-medium wrap-anywhere">{{ formData.server.name }}</dd>
            </div>
          </dl>
        </Card>
      </aside>

      <div class="application-content grid min-w-0 content-start gap-4">
        <Card v-if="!formData.is_recruiting" class="grid justify-items-start gap-4 rounded-2xl p-5 shadow-none sm:p-7">
          <LockKeyhole class="size-6 text-muted-foreground" aria-hidden="true" />
          <p class="font-medium">Сейчас гильдия не принимает заявки.</p>
          <Button as-child variant="outline" class="min-h-11 rounded-lg">
            <RouterLink :to="{ name: 'guilds' }">К списку гильдий</RouterLink>
          </Button>
        </Card>
        <Card v-else-if="success" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none sm:p-7">
          <div role="status" class="grid gap-2">
            <Check class="size-6 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 class="text-xl font-semibold">Заявка отправлена</h2>
            <p class="text-sm text-muted-foreground">Ожидайте решения руководства гильдии.</p>
          </div>
          <Button as-child variant="outline" class="mt-2 min-h-11 rounded-lg">
            <RouterLink :to="guildInfoLink">К гильдии</RouterLink>
          </Button>
        </Card>

        <template v-else>
          <Card v-if="!auth.isAuthenticated" class="grid gap-4 rounded-2xl p-5 shadow-none sm:p-6">
            <div class="grid gap-1">
              <h2 class="font-semibold">Войдите, чтобы подать заявку</h2>
              <p class="text-sm text-muted-foreground">Вопросы гильдии можно посмотреть до входа.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Button as-child class="min-h-10 rounded-lg">
                <RouterLink :to="{ name: 'login', query: { redirect: route.fullPath } }">
                  <LogIn aria-hidden="true" />
                  Войти
                </RouterLink>
              </Button>
              <Button as-child variant="outline" class="min-h-10 rounded-lg">
                <RouterLink :to="{ name: 'register', query: { redirect: route.fullPath } }">Регистрация</RouterLink>
              </Button>
            </div>
          </Card>

          <Card class="min-w-0 rounded-2xl shadow-none">
            <form aria-label="Анкета кандидата" @submit.prevent="submit">
              <div class="grid gap-5 p-5 sm:p-7">
                <p v-if="formData.application_form_description?.trim()" class="whitespace-pre-wrap wrap-anywhere">
                  {{ formData.application_form_description }}
                </p>
                <div class="grid min-w-0 gap-2">
                  <Label for="application-character">Персонаж <span class="text-muted-foreground">*</span></Label>
                  <Select
                    id="application-character"
                    v-model="selectedCharacterId"
                    :options="characterOptions"
                    :placeholder="charactersLoading ? 'Загрузка персонажей…' : 'Выберите персонажа'"
                    :disabled="disabled || !characterOptions.length"
                    required
                    trigger-class="h-11 w-full rounded-lg"
                    content-class="reading-theme"
                  />
                  <div v-if="characterError" class="flex flex-wrap items-center gap-2">
                    <p role="alert" class="text-sm text-destructive">{{ characterError }}</p>
                    <Button variant="outline" size="sm" @click="loadCharacters">Повторить</Button>
                  </div>
                  <p
                    v-else-if="auth.isAuthenticated && !charactersLoading && !characterOptions.length"
                    class="text-sm text-muted-foreground"
                  >
                    Нужен персонаж этой игры и сервера, который ещё не состоит в гильдии.
                    <RouterLink :to="{ name: 'my-characters-create' }" class="reading-link">Создать персонажа</RouterLink>
                  </p>
                </div>
                <ShadowAdmissionPicker
                  v-if="auth.isAuthenticated && selectedCharacterId"
                  v-model="shadowCharacterId"
                  :guild-id="guildId"
                  :character-id="Number(selectedCharacterId)"
                  :disabled="disabled"
                  content-class="reading-theme"
                  trigger-class="h-11 w-full rounded-lg"
                />
              </div>

              <section v-if="formData.application_form_fields.length" class="grid gap-5 border-t p-5 sm:p-7">
                <h2 class="font-semibold">Вопросы гильдии</h2>
                <ApplicationQuestion
                  v-for="field in formData.application_form_fields"
                  :key="field.id"
                  v-model="answers[field.id]"
                  :field="field"
                  :disabled="disabled"
                />
              </section>

              <div v-if="auth.isAuthenticated" class="grid gap-3 border-t px-5 py-4 sm:px-7">
                <p v-if="submitError" role="alert" class="text-sm text-destructive">{{ submitError }}</p>
                <div class="flex flex-wrap gap-2">
                  <Button type="submit" :disabled="!canSubmit" class="min-h-11 rounded-lg">
                    <Spinner v-if="submitting" class="size-4" />
                    {{ submitting ? 'Отправка…' : 'Подать заявку' }}
                    <ArrowRight v-if="!submitting" aria-hidden="true" />
                  </Button>
                  <Button as-child variant="outline" class="min-h-11 rounded-lg">
                    <RouterLink :to="guildInfoLink">Отмена</RouterLink>
                  </Button>
                </div>
              </div>
            </form>
          </Card>
        </template>
      </div>
    </div>
  </JournalFeed>
</template>

<style scoped>
.application-page {
  container-type: inline-size;
}

.application-layout {
  display: grid;
  grid-template-areas: "guild" "form";
  gap: 1rem;
  align-items: start;
}

.guild-summary {
  grid-area: guild;
}

.guild-details {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.application-content {
  grid-area: form;
}

@container (min-width: 46rem) {
  .application-layout {
    grid-template-areas: "form guild";
    grid-template-columns: minmax(0, 1fr) minmax(14rem, 17rem);
    gap: 1.5rem;
  }

  .guild-details {
    grid-template-columns: 1fr;
  }
}
</style>
