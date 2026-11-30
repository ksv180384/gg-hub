<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { RouterLink } from 'vue-router';
import { useAdminJournalStore } from '@/stores/adminJournal';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';
import { PERMISSION_ACCESS_ADMIN, PERMISSION_VIEW_POLLS } from '@/shared/api/authApi';
import { guildsApi, type UserGuildItem } from '@/shared/api/guildsApi';
import { cn } from '@/shared/lib/utils';

const SIDEBAR_STORAGE_KEY_GUILD_PREFIX = 'gg-sidebar-open-guild-';

const route = useRoute();
const personalApplicationsActive = computed(() =>
  route.name === 'user-applications' || route.name === 'guild-application-my'
);
const auth = useAuthStore();
const siteContext = useSiteContextStore();

const userGuilds = ref<UserGuildItem[]>([]);
const guildsLoading = ref(false);
const myActiveApplicationsCount = ref(0);
/** Множество id гильдий с раскрытым подменю (можно держать открытыми несколько). */
const openGuildIds = ref<Set<number>>(new Set());

const props = withDefaults(
  defineProps<{
    /** Встроено в правое мобильное меню шапки (игра / админ). */
    embedded?: boolean;
    /** Заголовок раздела выводится снаружи (например, в шапке над общим меню). */
    suppressEmbeddedHeading?: boolean;
  }>(),
  { embedded: false, suppressEmbeddedHeading: false }
);

const emit = defineEmits<{ navigate: [] }>();

function onMobileNavigate() {
  if (props.embedded) emit('navigate');
}

type GuildSubmenuItem = { pathSuffix: string; label: string; query?: Record<string, string> };

const guildSubmenuItems: GuildSubmenuItem[] = [
  { pathSuffix: '/posts', label: 'Журнал гильдии' },
  { pathSuffix: '/settings', label: 'Информация' },
  { pathSuffix: '/roster', label: 'Состав' },
  { pathSuffix: '/bank', label: 'Хранилище гильдии' },
  { pathSuffix: '/auction', label: 'Аукцион' },
  { pathSuffix: '/raids', label: 'Рейды|Группы|КП' },
  { pathSuffix: '/applications', label: 'Заявки и приглашения' },
  { pathSuffix: '/calendar', label: 'Календарь событий' },
  { pathSuffix: '/events', label: 'События' },
  { pathSuffix: '/polls', label: 'Голосования' },
  { pathSuffix: '/roulette', label: 'Рулетка' },
  { pathSuffix: '/roles', label: 'Роли и права' },
  { pathSuffix: '/activity', label: 'История гильдии' },
];

function guildPath(guildId: number, pathSuffix: string): string {
  return `/guilds/${guildId}${pathSuffix}`;
}

function guildItemLocation(guildId: number, item: GuildSubmenuItem) {
  const path = guildPath(guildId, item.pathSuffix);
  if (item.query && Object.keys(item.query).length > 0) {
    return { path, query: { ...item.query } };
  }
  return path;
}

function isGuildSubmenuActive(guildId: number, item: GuildSubmenuItem): boolean {
  if (route.name === 'guild-application-my') return false;
  const base = guildPath(guildId, item.pathSuffix);
  if (route.path !== base && !route.path.startsWith(base + '/')) {
    return false;
  }
  if (item.query) {
    for (const [key, val] of Object.entries(item.query)) {
      if (String(route.query[key] ?? '') !== String(val)) {
        return false;
      }
    }
  }
  return true;
}

const adminJournal = useAdminJournalStore();

const adminItems: { to: string; label: string; permission?: string }[] = [
  { to: '/admin/landing-cta', label: 'Клики лендинга' },
  { to: '/admin/journal', label: 'Журнал' },
  { to: '/admin/comments', label: 'Комментарии' },
  { to: '/admin/feedback', label: 'Обращения' },
  { to: '/admin/application-comments', label: 'Комментарии заявок' },
  { to: '/admin/polls', label: 'Голосования', permission: PERMISSION_VIEW_POLLS },
  { to: '/admin/games', label: 'Игры' },
  { to: '/admin/users', label: 'Пользователи' },
  { to: '/admin/characters', label: 'Персонажи' },
  { to: '/admin/testing', label: 'Тестирование' },
  { to: '/admin/roles', label: 'Роли пользователей' },
  { to: '/admin/permissions', label: 'Права пользователей' },
  { to: '/admin/permission-groups', label: 'Категории прав' },
  { to: '/admin/guild-permissions', label: 'Права гильдии' },
  { to: '/admin/tags', label: 'Теги' },
];

const showAdminBlock = computed(
  () =>
    siteContext.isAdmin &&
    (auth.hasPermission(PERMISSION_ACCESS_ADMIN) || auth.hasPermission(PERMISSION_VIEW_POLLS))
);

const visibleAdminItems = computed(() =>
  adminItems.filter((item) => {
    if (auth.hasPermission(PERMISSION_ACCESS_ADMIN)) return true;
    return item.permission && auth.hasPermission(item.permission);
  })
);

const sidebarTitle = computed(() => {
  if (showAdminBlock.value) return 'Админ';
  return siteContext.game?.name ?? 'Игра';
});

const isAdminRoute = (path: string) => route.path === path || route.path.startsWith(path + '/');

async function loadAdminPendingCount() {
  if (!showAdminBlock.value) return;
  await adminJournal.refreshPendingCount();
}

async function loadMyActiveApplicationsCount() {
  if (!auth.isAuthenticated) {
    myActiveApplicationsCount.value = 0;
    return;
  }
  try {
    myActiveApplicationsCount.value = await guildsApi.getMyActiveGuildApplicationsCount();
  } catch {
    myActiveApplicationsCount.value = 0;
  }
}

async function loadUserGuilds() {
  const game = siteContext.game;
  if (!auth.isAuthenticated || !game?.id) {
    userGuilds.value = [];
    return;
  }
  guildsLoading.value = true;
  openGuildIds.value = new Set();
  try {
    userGuilds.value = await guildsApi.getMyGuildsForGame(game.id);
    const key = SIDEBAR_STORAGE_KEY_GUILD_PREFIX + game.id;
    try {
      const saved = localStorage.getItem(key);
      if (saved === null && userGuilds.value[0]) {
        openGuildIds.value = new Set([userGuilds.value[0].id]);
      } else if (saved) {
        const ids = saved.split(',').map((s) => Number(s.trim())).filter(Number.isInteger);
        const valid = new Set(userGuilds.value.filter((g) => ids.includes(g.id)).map((g) => g.id));
        if (valid.size > 0) openGuildIds.value = valid;
      }
    } catch {
      /* ignore */
    }
  } catch {
    userGuilds.value = [];
  } finally {
    guildsLoading.value = false;
  }
}

function toggleGuild(guildId: number) {
  const next = new Set(openGuildIds.value);
  if (next.has(guildId)) next.delete(guildId);
  else next.add(guildId);
  openGuildIds.value = next;
  const game = siteContext.game;
  if (game?.id != null) {
    try {
      const key = SIDEBAR_STORAGE_KEY_GUILD_PREFIX + game.id;
      localStorage.setItem(key, [...next].join(','));
    } catch {
      /* ignore */
    }
  }
}

function isGuildOpen(guildId: number): boolean {
  return openGuildIds.value.has(guildId);
}

function topGameLinkClass(active: boolean) {
  if (props.embedded) {
    return cn(
      'rounded-md px-3 py-2 text-base font-medium transition-colors hover:bg-muted/50',
      active ? 'bg-muted text-foreground' : 'text-muted-foreground'
    );
  }
  return cn(
    'rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--sidebar-accent)] hover:text-[var(--sidebar-accent-foreground)]',
    active ? 'bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)]' : ''
  );
}

function guildHeaderBtnClass(guildId: number) {
  if (props.embedded) {
    return cn(
      'flex w-full items-center justify-between gap-1 rounded-md px-3 py-2 text-left text-base font-medium text-foreground transition-colors hover:bg-muted/50',
      isGuildOpen(guildId) ? 'bg-muted/50' : ''
    );
  }
  return cn(
    'flex w-full items-center justify-between gap-1 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-[var(--sidebar-accent)] hover:text-[var(--sidebar-accent-foreground)]',
    isGuildOpen(guildId) ? 'bg-[var(--sidebar-accent)]/50' : ''
  );
}

function guildSubLinkClass(guildId: number, item: GuildSubmenuItem) {
  const active = isGuildSubmenuActive(guildId, item);
  if (props.embedded) {
    return cn(
      'block rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/50',
      active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground'
    );
  }
  return cn(
    'rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-[var(--sidebar-accent)] hover:text-[var(--sidebar-accent-foreground)]',
    active ? 'bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)]' : ''
  );
}

function adminLinkClass(active: boolean) {
  if (props.embedded) {
    return cn(
      'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-base font-medium transition-colors hover:bg-muted/50',
      active ? 'bg-muted text-foreground' : 'text-muted-foreground'
    );
  }
  return cn(
    'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--sidebar-accent)] hover:text-[var(--sidebar-accent-foreground)]',
    active ? 'bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)]' : ''
  );
}

function guildSubmenuWrapClass() {
  return props.embedded
    ? 'ml-2 mt-1 flex flex-col gap-0.5 border-l border-border pl-2'
    : 'ml-2 mt-1 flex flex-col gap-0.5 border-l border-[var(--sidebar-border)] pl-2';
}

onMounted(() => {
  loadUserGuilds();
  loadMyActiveApplicationsCount();
});

watch(() => siteContext.game?.id, () => loadUserGuilds());
watch(() => siteContext.guildsRefreshTrigger, () => loadUserGuilds());
watch(() => siteContext.applicationsRefreshTrigger, loadMyActiveApplicationsCount);
watch(
  () => auth.isAuthenticated,
  (isAuth) => {
    if (isAuth) {
      loadUserGuilds();
      loadMyActiveApplicationsCount();
    } else {
      userGuilds.value = [];
      myActiveApplicationsCount.value = 0;
    }
  }
);
watch(showAdminBlock, (v) => v && loadAdminPendingCount(), { immediate: true });
</script>

<template>
  <div
    :class="cn(
      'flex flex-col',
      embedded
        ? 'min-h-0 flex-1 bg-background text-foreground'
        : 'h-full bg-[var(--sidebar)] text-[var(--sidebar-foreground)]',
    )"
  >
    <div
      v-if="!embedded"
      class="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--sidebar-border)] px-4"
    >
      <span class="font-semibold">{{ sidebarTitle }}</span>
    </div>
    <div
      v-else-if="!suppressEmbeddedHeading"
      class="shrink-0 border-b border-border px-1 pb-3"
    >
      <span class="text-sm font-semibold">{{ sidebarTitle }}</span>
    </div>
    <nav
      :class="cn(
        'flex flex-col gap-1',
        embedded ? 'min-h-0 flex-1 overflow-y-auto px-0 py-1' : 'flex-1 overflow-y-auto p-2',
      )"
    >
      <template v-if="siteContext.isGameSubdomain">
        <RouterLink to="/" :class="topGameLinkClass(route.path === '/')" @click="onMobileNavigate">
          Журнал
        </RouterLink>
        <RouterLink
          to="/characters"
          :class="topGameLinkClass(route.path === '/characters' || route.path.startsWith('/characters/'))"
          @click="onMobileNavigate"
        >
          Персонажи
        </RouterLink>
        <RouterLink
          to="/applications"
          :class="topGameLinkClass(personalApplicationsActive)"
          :aria-current="personalApplicationsActive ? 'location' : undefined"
          @click="onMobileNavigate"
        >
          <span class="relative block min-w-0 pr-6">
            <span class="block truncate">Заявки и приглашения</span>
            <span
              v-if="myActiveApplicationsCount > 0"
              class="absolute -top-1 right-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/20 px-1 text-[10px] font-medium leading-none text-destructive"
            >
              {{ myActiveApplicationsCount }}
            </span>
          </span>
        </RouterLink>

        <template v-if="guildsLoading">
          <div class="px-3 py-2 text-sm text-muted-foreground">Загрузка гильдий…</div>
        </template>
        <template v-else-if="userGuilds.length > 0">
          <div v-for="guild in userGuilds" :key="guild.id" class="mt-1">
            <button
              type="button"
              :class="guildHeaderBtnClass(guild.id)"
              :aria-expanded="isGuildOpen(guild.id)"
              @click="toggleGuild(guild.id)"
            >
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate">
                  {{ userGuilds.length === 1 ? 'Гильдия' : guild.name }}
                </span>
                <svg
                  v-if="guild.is_leader"
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  class="shrink-0 text-amber-500"
                  aria-label="Лидер"
                >
                  <path d="M2 17l2-7 4 3 4-6 4 6 4-3 2 7H2zm0 2h20v2H2v-2z" />
                </svg>
              </span>
              <span
                class="inline-block shrink-0 text-[10px] transition-transform duration-200"
                :class="isGuildOpen(guild.id) ? '' : '-rotate-90'"
                aria-hidden
              >
                ▼
              </span>
            </button>
            <Transition
              enter-active-class="transition-all duration-200 ease-out overflow-hidden"
              enter-from-class="opacity-0 -translate-y-2 max-h-0"
              enter-to-class="opacity-100 translate-y-0 max-h-[320px]"
              leave-active-class="transition-all duration-200 ease-in overflow-hidden"
              leave-from-class="opacity-100 translate-y-0 max-h-[320px]"
              leave-to-class="opacity-0 -translate-y-2 max-h-0"
            >
              <div v-if="isGuildOpen(guild.id)" :class="guildSubmenuWrapClass()">
                <RouterLink
                  v-for="item in guildSubmenuItems"
                  :key="item.pathSuffix + (item.query ? JSON.stringify(item.query) : '')"
                  v-show="
                    (item.pathSuffix !== '/roles' || guild.can_access_roles)
                      && (item.pathSuffix !== '/auction' || guild.dkp_enabled)
                  "
                  :to="guildItemLocation(guild.id, item)"
                  :class="guildSubLinkClass(guild.id, item)"
                  @click="onMobileNavigate"
                >
                  <span class="relative block min-w-0 pr-6">
                    <span class="block truncate">{{ item.label }}</span>
                    <span
                      v-if="item.pathSuffix === '/applications' && guild.can_invite && (guild.pending_applications_count ?? 0) > 0"
                      class="absolute -top-1 right-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/20 px-1 text-[10px] font-medium leading-none text-destructive"
                    >
                      {{ guild.pending_applications_count }}
                    </span>
                  </span>
                </RouterLink>
              </div>
            </Transition>
          </div>
        </template>
      </template>

      <template v-if="showAdminBlock">
        <RouterLink
          v-for="item in visibleAdminItems"
          :key="item.to"
          :to="item.to"
          :class="adminLinkClass(isAdminRoute(item.to))"
          @click="onMobileNavigate"
        >
          <span>{{ item.label }}</span>
          <span
            v-if="item.to === '/admin/journal' && adminJournal.pendingCount > 0"
            class="shrink-0 rounded-full bg-destructive/90 px-2 py-0.5 text-xs font-medium text-destructive-foreground"
          >
            {{ adminJournal.pendingCount }}
          </span>
        </RouterLink>
      </template>
    </nav>
  </div>
</template>
