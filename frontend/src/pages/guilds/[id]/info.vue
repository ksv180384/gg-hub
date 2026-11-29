<script setup lang="ts">
import { guildInitials } from '@/entities/guild/guildInitials';
import { ArrowLeft, ArrowRight, BookOpen, ScrollText } from '@lucide/vue';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'radix-vue';
import GuildFacts from '@/entities/guild/GuildFacts.vue';
import GuildRecruitmentStatus from '@/entities/guild/GuildRecruitmentStatus.vue';
import { Badge, Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import PostPreviewContent from '@/shared/ui/post/PostPreviewContent.vue';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { guildsApi, type Guild } from '@/shared/api/guildsApi';
import { ref, computed, watch, onServerPrefetch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { applyPageSeo, getSiteOrigin } from '@/shared/lib/usePageSeo';
import { useSsrPageDataStore } from '@/stores/ssrPageData';

type TabId = 'about' | 'charter';

const route = useRoute();
const router = useRouter();
const ssrPageData = useSsrPageDataStore();

const guildId = computed(() => Number(route.params.id));
const initialGuild =
  ssrPageData.guildInfo && Number(ssrPageData.guildInfo.id) === Number(route.params.id)
    ? ssrPageData.guildInfo
    : null;
const guild = ref<Guild | null>(initialGuild);
const loading = ref(!initialGuild);
const error = ref<string | null>(null);

const siteOrigin = getSiteOrigin();
let cleanupSeo: (() => void) | null = null;

const activeTab = ref<TabId>('about');

const tabs = [
  { id: 'about', label: 'О гильдии', icon: BookOpen },
  { id: 'charter', label: 'Устав', icon: ScrollText },
] as const;

function setTab(id: TabId) {
  activeTab.value = id;
  if (!route.query.tab) return;
  const { tab: _removed, ...rest } = route.query;
  router.replace({
    name: 'guild-info',
    params: { id: String(guildId.value) },
    ...(Object.keys(rest).length > 0 ? { query: rest } : {}),
  });
}

watch(
  () => String(route.query.tab ?? ''),
  (tab) => {
    if (tab === 'roster') {
      const { tab: _t, ...rest } = route.query;
      router.replace({
        name: 'guild-info',
        params: { id: String(guildId.value) },
        ...(Object.keys(rest).length > 0 ? { query: rest } : {}),
      });
      activeTab.value = 'about';
      return;
    }
    if (tab === 'charter') {
      activeTab.value = 'charter';
    }
  },
  { immediate: true },
);

async function loadGuild() {
  const id = guildId.value;
  if (!id) return;
  if (guild.value && Number(guild.value.id) === id) {
    loading.value = false;
    return;
  }
  loading.value = true;
  guild.value = null;
  error.value = null;
  try {
    const profile = await guildsApi.getGuild(id);
    if (id !== guildId.value) return;
    guild.value = profile;
    ssrPageData.setGuildInfo(profile);
  } catch (e: unknown) {
    if (id !== guildId.value) return;
    const err = e as { status?: number };
    if (err.status === 404) {
      router.replace('/guilds');
      return;
    }
    error.value = 'Не удалось загрузить гильдию';
  } finally {
    if (id === guildId.value) loading.value = false;
  }
}

watch(guildId, loadGuild, { immediate: typeof window !== 'undefined' });

onServerPrefetch(loadGuild);

function stripHtmlToText(html: string): string {
  if (!html) return '';
  // В about_text может быть HTML; делаем безопасный plain-text для description.
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function truncate(text: string, maxLen: number): string {
  const s = (text ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

watch(
  () => guild.value,
  (g) => {
    if (typeof window === 'undefined') return;

    cleanupSeo?.();
    cleanupSeo = null;

    if (!g) return;

    const gameName = (g.game?.name ?? '').trim();
    const serverName = (g.server?.name ?? '').trim();
    const titleBase = gameName ? `${g.name} — гильдия ${gameName}` : `${g.name} — гильдия`;
    const title = `${titleBase} — gg-hub`;

    const aboutText = g.about_text ? stripHtmlToText(g.about_text) : '';
    const tagText = (g.tags ?? []).map((t) => t.name).filter(Boolean).slice(0, 8).join(', ');
    const parts = [
      aboutText,
      gameName ? `Игра: ${gameName}.` : '',
      serverName ? `Сервер: ${serverName}.` : '',
      tagText ? `Теги: ${tagText}.` : '',
      'Профиль гильдии на gg-hub.',
    ].filter(Boolean);
    const description = truncate(parts.join(' '), 160);

    const keywordsParts = [
      g.name,
      gameName ? `гильдия ${gameName}` : 'гильдия',
      serverName ? `сервер ${serverName}` : '',
      ...(g.tags ?? []).map((t) => t.name),
      'каталог гильдий',
      'gg-hub',
    ]
      .map((s) => s?.trim())
      .filter((s): s is string => !!s);
    const keywords = [...new Set(keywordsParts)].slice(0, 18).join(', ');

    const canonicalUrl = `${siteOrigin}/guilds/${g.id}/info`;
    const ogImageUrl = g.logo_url ? storageImageUrl(g.logo_url) : undefined;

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

const logoDisplayUrl = computed(() => {
  return storageImageUrl(guild.value?.logo_url || guild.value?.logo_card_url);
});

const logoErrored = ref(false);

watch(
  logoDisplayUrl,
  () => {
    logoErrored.value = false;
  },
);

const showLogoImage = computed(() => !!logoDisplayUrl.value && !logoErrored.value);

</script>

<template>
  <JournalFeed aria-label="Профиль гильдии" class="guild-profile">
    <RouterLink
      :to="{ name: 'guilds' }"
      class="inline-flex min-h-9 items-center gap-2 justify-self-start text-sm text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      Каталог гильдий
    </RouterLink>

    <Card v-if="loading" role="status" class="grid gap-5 rounded-2xl p-5 shadow-none sm:p-8">
      <span class="sr-only">Загрузка гильдии</span>
      <div class="flex items-center gap-4">
        <Skeleton class="size-20 shrink-0 rounded-xl" />
        <Skeleton class="h-7 w-2/5" />
      </div>
      <Skeleton class="h-12 w-full" />
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" @click="loadGuild()">Повторить</Button>
    </Card>

    <template v-else-if="guild">
      <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
        <header class="flex flex-wrap items-center gap-x-6 gap-y-4 p-5 sm:p-7">
          <div class="flex min-w-0 flex-[1_1_20rem] items-center gap-4 sm:gap-5">
            <div class="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-muted sm:size-24">
              <img
                v-if="showLogoImage"
                :src="logoDisplayUrl"
                :alt="`Герб гильдии ${guild.name}`"
                class="size-full object-cover"
                @error="logoErrored = true"
              />
              <span v-else aria-hidden="true" class="text-3xl font-semibold tracking-tight">{{ guildInitials(guild.name) }}</span>
            </div>
            <div class="grid min-w-0 gap-1.5">
              <GuildRecruitmentStatus :recruiting="guild.is_recruiting" />
              <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
                {{ guild.name }}
              </h1>
              <div v-if="guild.game?.name || guild.tags?.length" class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <p v-if="guild.game?.name" class="text-sm text-muted-foreground wrap-anywhere">
                  {{ guild.game.name }}
                </p>
                <ul v-if="guild.tags?.length" aria-label="Теги гильдии" class="flex min-w-0 flex-wrap gap-1.5">
                  <li v-for="tag in guild.tags" :key="tag.id" class="max-w-full">
                    <Badge variant="outline" class="rounded-full bg-muted/40 px-2.5 font-normal wrap-anywhere">
                      {{ tag.name }}
                    </Badge>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          <Button v-if="guild.is_recruiting" as-child class="apply-link min-h-11 rounded-lg">
            <RouterLink :to="{ name: 'guild-application-form', params: { id: guild.id } }">
              Подать заявку
              <ArrowRight aria-hidden="true" />
            </RouterLink>
          </Button>
        </header>

        <GuildFacts :guild="guild" class="profile-facts border-t bg-muted/20 px-5 py-4 sm:px-7" />
      </Card>

      <Card class="min-w-0 rounded-2xl shadow-none">
        <TabsRoot :model-value="activeTab" @update:model-value="setTab">
          <TabsList aria-label="Разделы профиля" class="flex gap-4 border-b px-5 sm:gap-6 sm:px-7">
            <TabsTrigger
              v-for="tab in tabs"
              :key="tab.id"
              :value="tab.id"
              class="inline-flex min-h-13 items-center gap-2 border-b-2 border-transparent px-1 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-ring data-[state=active]:border-foreground data-[state=active]:text-foreground"
            >
              <component :is="tab.icon" class="size-4 shrink-0" aria-hidden="true" />
              {{ tab.label }}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="about" class="min-w-0 p-5 sm:p-7">
            <PostPreviewContent
              v-if="guild.about_text?.trim()"
              :content="guild.about_text"
              is-html
              layout="stacked"
              class="max-w-[72ch]"
            />
            <p v-else class="text-sm text-muted-foreground">Гильдия пока не добавила описание.</p>
          </TabsContent>
          <TabsContent value="charter" class="min-w-0 p-5 sm:p-7">
            <p v-if="guild.charter_text?.trim()" class="max-w-[72ch] leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {{ guild.charter_text }}
            </p>
            <p v-else class="text-sm text-muted-foreground">Устав пока не опубликован.</p>
          </TabsContent>
        </TabsRoot>
      </Card>
    </template>
  </JournalFeed>
</template>

<style scoped>
.guild-profile {
  container-type: inline-size;
}

@container (min-width: 38rem) {
  .profile-facts {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@container (max-width: 28rem) {
  .apply-link {
    width: 100%;
  }
}
</style>
