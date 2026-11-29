<script setup lang="ts">
import HeaderActionButton from './HeaderActionButton.vue';
import { ref, computed, watch, nextTick, inject } from 'vue';
import { useRoute } from 'vue-router';
import { RouterLink } from 'vue-router';
import {
  Avatar,
  Button,
  Sheet,
  Separator,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SiteLogo,
  Spinner,
} from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import { loginLocation } from '@/shared/lib/shadowClaimReturn';
import { useSiteContextStore } from '@/stores/siteContext';
import { useThemeStore } from '@/stores/theme';
import type { ThemePreference } from '@/stores/theme';
import { notificationsApi, type NotificationItem } from '@/shared/api/notificationsApi';
import { guildsApi, type UserPollItem } from '@/shared/api/guildsApi';
import { PERMISSION_ACCESS_ADMIN, PERMISSION_VIEW_POLLS } from '@/shared/api/authApi';
import { useNotificationsSocket } from '@/shared/lib/useNotificationsSocket';
import { useGuildPollsSocket } from '@/shared/lib/useGuildPollsSocket';
import NotificationsDrawer from '@/widgets/header/NotificationsDrawer.vue';
import PollsDrawer from '@/widgets/header/PollsDrawer.vue';
import TodaysEventsDrawer from '@/widgets/header/TodaysEventsDrawer.vue';
import { getMainSiteOrigin, mainSiteOriginSsrKey } from '@/shared/lib/mainSiteOriginSsr';

interface Props {
  mobileMenuSidebarVisible: boolean;
  readingLayout?: boolean;
}

const props = defineProps<Props>();

const route = useRoute();
const auth = useAuthStore();
const siteContext = useSiteContextStore();
const theme = useThemeStore();
/** Совпадает с тем, что посчитал entry-server по Host запроса (клиентский stub AsyncLocalStorage недоступен в компонентах). */
const mainSiteOriginFromSsr = inject(mainSiteOriginSsrKey, undefined as string | undefined);
const hasMobileMenuSidebar = computed(() => props.mobileMenuSidebarVisible);

const showMobileSidebarAdminBlock = computed(
  () =>
    siteContext.isAdmin &&
    (auth.hasPermission(PERMISSION_ACCESS_ADMIN) || auth.hasPermission(PERMISSION_VIEW_POLLS))
);

/** Заголовок игры/админки в верхней части мобильного меню (над общей навигацией). */
const mobileSheetContextTitle = computed(() => {
  if (!hasMobileMenuSidebar.value) return '';
  if (showMobileSidebarAdminBlock.value) return 'Админ';
  return siteContext.game?.name ?? 'Игра';
});

const mobileMenuOpen = ref(false);

function closeMobileMenu() {
  mobileMenuOpen.value = false;
}
const notificationsDrawerOpen = ref(false);
const notifications = ref<NotificationItem[]>([]);
const unreadCount = ref(0);
const loadingNotifications = ref(false);
const loadingMoreNotifications = ref(false);
const notificationsHasMore = ref(false);
const notificationsPage = ref(1);
const expandedId = ref<number | null>(null);
const deletingNotificationId = ref<number | null>(null);
const bulkDeletingNotifications = ref(false);

const currentUserId = computed(() => auth.user?.id ?? null);

useNotificationsSocket({
  userId: currentUserId,
  onCreated: ({ notification, unreadCount: count }) => {
    if (notifications.value.some((n) => n.id === notification.id)) return;
    notifications.value = [notification, ...notifications.value];
    unreadCount.value = count;
  },
  onDeleted: ({ ids, unreadCount: count }) => {
    if (ids.length === 0) return;
    const removed = new Set(ids);
    notifications.value = notifications.value.filter((n) => !removed.has(n.id));
    unreadCount.value = count;
  },
  onRead: ({ id, readAt, unreadCount: count }) => {
    const idx = notifications.value.findIndex((n) => n.id === id);
    const existing = idx !== -1 ? notifications.value[idx] : undefined;
    if (existing && !existing.read_at) {
      notifications.value[idx] = { ...existing, read_at: readAt };
    }
    unreadCount.value = count;
  },
});

const pollsDrawerOpen = ref(false);
const polls = ref<UserPollItem[]>([]);
const loadingPolls = ref(false);

const userGuildIds = computed<number[]>(() => auth.user?.guild_ids ?? []);
const hasUserGuilds = computed(() => userGuildIds.value.length > 0);

let pollRefreshTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleUserPollsReload() {
  if (!auth.isAuthenticated) return;
  if (pollRefreshTimer !== null) return;
  pollRefreshTimer = setTimeout(() => {
    pollRefreshTimer = null;
    if (auth.isAuthenticated) void loadPolls();
  }, 150);
}

useGuildPollsSocket({
  guildIds: userGuildIds,
  onChanged: ({ guildId, pollId }) => {
    const gid = Number(guildId);
    const pid = Number(pollId);
    if (!Number.isFinite(gid) || gid <= 0) return;
    if (!Number.isFinite(pid) || pid <= 0) return;
    scheduleUserPollsReload();
  },
  onDeleted: ({ guildId, pollId }) => {
    const gid = Number(guildId);
    const pid = Number(pollId);
    if (!Number.isFinite(gid) || gid <= 0) return;
    if (!Number.isFinite(pid) || pid <= 0) return;
    polls.value = polls.value.filter((p) => !(p.guild_id === gid && p.id === pid));
  },
});

async function loadNotifications() {
  if (!auth.isAuthenticated) return;
  loadingNotifications.value = true;
  notifications.value = [];
  notificationsPage.value = 1;
  try {
    const { data, unreadCount: count, hasMore, currentPage } = await notificationsApi.getList(1);
    notifications.value = data;
    unreadCount.value = count;
    notificationsHasMore.value = hasMore;
    notificationsPage.value = currentPage;
  } catch {
    notifications.value = [];
  } finally {
    loadingNotifications.value = false;
  }
}

async function loadMoreNotifications() {
  if (!notificationsHasMore.value || loadingMoreNotifications.value || loadingNotifications.value) return;
  loadingMoreNotifications.value = true;
  try {
    const nextPage = notificationsPage.value + 1;
    const { data, unreadCount: count, hasMore, currentPage } = await notificationsApi.getList(nextPage);
    notifications.value = [...notifications.value, ...data];
    unreadCount.value = count;
    notificationsHasMore.value = hasMore;
    notificationsPage.value = currentPage;
  } finally {
    loadingMoreNotifications.value = false;
  }
}

async function loadPolls() {
  if (!auth.isAuthenticated) return;
  if (loadingPolls.value) return;
  if (!hasUserGuilds.value) {
    polls.value = [];
    loadingPolls.value = false;
    return;
  }
  loadingPolls.value = true;
  polls.value = [];
  try {
    const gameId = siteContext.game?.id ?? null;
    polls.value = await guildsApi.getUserPolls(gameId);
  } catch {
    polls.value = [];
  } finally {
    loadingPolls.value = false;
  }
}

function onPollUpdated(updated: UserPollItem) {
  const idx = polls.value.findIndex((p) => p.guild_id === updated.guild_id && p.id === updated.id);
  if (idx !== -1) polls.value[idx] = updated;
}

const unvotedPollsCount = computed(() =>
  polls.value.filter((p) => !p.is_closed && p.my_vote_option_id == null).length
);

watch(pollsDrawerOpen, (open) => {
  if (open && auth.isAuthenticated) loadPolls();
});

watch(() => siteContext.pollsRefreshTrigger, (val) => {
  if (val > 0 && auth.isAuthenticated) loadPolls();
});

watch(
  () => [
    siteContext.data !== null,
    siteContext.game?.id ?? null,
    siteContext.isGameSubdomain,
    auth.isAuthenticated,
    hasUserGuilds.value,
  ] as const,
  ([contextReady, gameId, isGameSubdomain, isAuthenticated, hasGuilds]) => {
    if (!isAuthenticated || !hasGuilds) {
      pollsDrawerOpen.value = false;
      polls.value = [];
      return;
    }
    if (!contextReady || (isGameSubdomain && gameId === null)) return;
    void loadPolls();
  },
  { immediate: true }
);

watch(notificationsDrawerOpen, (open) => {
  if (open && auth.isAuthenticated) loadNotifications();
});

watch(() => auth.isAuthenticated, (isAuth) => {
  if (isAuth) {
    loadNotifications();
  } else {
    notifications.value = [];
    unreadCount.value = 0;
  }
}, { immediate: true });

function onNotificationClick(n: NotificationItem) {
  expandedId.value = expandedId.value === n.id ? null : n.id;
}

async function onNotificationMouseEnter(n: NotificationItem) {
  if (n.read_at) return;
  try {
    await notificationsApi.markAsRead(n.id);
    unreadCount.value = Math.max(0, unreadCount.value - 1);
    const idx = notifications.value.findIndex((x) => x.id === n.id);
    if (idx !== -1) notifications.value[idx] = { ...n, read_at: new Date().toISOString() };
  } catch {
    // ignore
  }
}

async function deleteNotification(id: number) {
  if (deletingNotificationId.value !== null) return;
  deletingNotificationId.value = id;
  try {
    await notificationsApi.delete(id);
    notifications.value = notifications.value.filter((x) => x.id !== id);
    unreadCount.value = notifications.value.filter((x) => !x.read_at).length;
  } catch {
    // ignore
  } finally {
    deletingNotificationId.value = null;
  }
}

async function deleteNotificationsMany(ids: number[]) {
  if (bulkDeletingNotifications.value) return;
  const clean = ids.filter((id) => Number.isFinite(id) && id > 0);
  if (clean.length === 0) return;
  bulkDeletingNotifications.value = true;
  try {
    const removed = await notificationsApi.deleteMany(clean);
    const removedSet = new Set(removed.length > 0 ? removed : clean);
    notifications.value = notifications.value.filter((x) => !removedSet.has(x.id));
    unreadCount.value = notifications.value.filter((x) => !x.read_at).length;
  } catch {
    // ignore
  } finally {
    bulkDeletingNotifications.value = false;
  }
}

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Светлая тема' },
  { value: 'dark', label: 'Тёмная тема' },
  { value: 'system', label: 'Системная тема' },
];

function setTheme(value: ThemePreference) {
  void nextTick(() => {
    theme.setPreference(value);
  });
}

watch(
  () => route.path,
  () => {
    mobileMenuOpen.value = false;
  }
);

const mainSiteHref = computed(() => `${getMainSiteOrigin(mainSiteOriginFromSsr)}/`);
const gamesHref = computed(() => `${getMainSiteOrigin(mainSiteOriginFromSsr)}/games`);

const navItems = computed(() => [
  { to: '/', label: 'Главная' },
  { to: '/guilds', label: 'Гильдии' },
  { to: '/games', href: gamesHref.value, label: 'Игры', external: true },
]);

/** Активный пункт верхнего меню: главная только по точному пути, остальные — раздел и вложенные URL. */
function isNavActive(itemTo: string): boolean {
  if (itemTo === '/guilds' && route.name === 'guild-application-my') return false;
  const path = route.path;
  if (itemTo === '/') {
    return path === '/';
  }
  return path === itemTo || path.startsWith(`${itemTo}/`);
}
</script>

<template>
  <div v-if="readingLayout" class="border-b bg-card px-4 py-2 md:hidden">
    <a :href="mainSiteHref" aria-label="GG-HUB" class="inline-flex min-h-9 items-center">
      <SiteLogo :size="32" />
    </a>
  </div>
  <header class="fixed inset-x-0 bottom-0 z-40 w-full border-t bg-background pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:bottom-auto md:z-20 md:border-b md:border-t-0 md:bg-background/95 md:pb-0 md:backdrop-blur md:supports-[backdrop-filter]:bg-background/60">
    <div
      class="flex h-16 items-stretch justify-between px-1 md:grid md:h-14 md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-4 md:px-6"
    >
      <div class="hidden min-w-0 shrink-0 items-center gap-2 md:flex md:justify-self-start">
        <a :href="mainSiteHref" aria-label="GG-HUB" class="group flex shrink-0 items-center gap-2 font-semibold">
          <SiteLogo :size="36" class="transition-transform group-hover:scale-105" />
        </a>
        <div class="shrink-0 md:hidden">
          <slot name="sidebar-trigger" />
        </div>
      </div>

      <nav
        class="hidden min-w-0 items-center justify-center gap-1 md:flex md:justify-self-center"
        aria-label="Основная навигация"
      >
        <template v-for="item in navItems" :key="item.to">
          <a
            v-if="item.external"
            :href="item.href"
            class="relative rounded-md px-3 py-2 text-sm font-medium text-foreground/75 transition-[color,opacity] hover:text-foreground"
            :class="
              isNavActive(item.to)
                ? 'text-foreground font-semibold after:pointer-events-none after:absolute after:inset-x-3 after:bottom-1 after:h-px after:rounded-full after:bg-primary/70'
                : ''
            "
            :aria-current="isNavActive(item.to) ? 'page' : undefined"
          >
            {{ item.label }}
          </a>
          <RouterLink
            v-else
            :to="item.to"
            class="relative rounded-md px-3 py-2 text-sm font-medium text-foreground/75 transition-[color,opacity] hover:text-foreground"
            :class="
              isNavActive(item.to)
                ? 'text-foreground font-semibold after:pointer-events-none after:absolute after:inset-x-3 after:bottom-1 after:h-px after:rounded-full after:bg-primary/70'
                : ''
            "
            :aria-current="isNavActive(item.to) ? 'page' : undefined"
          >
            {{ item.label }}
          </RouterLink>
        </template>
      </nav>

      <div class="flex h-full w-full min-w-0 items-stretch justify-around gap-0 md:h-auto md:w-auto md:items-center md:justify-end md:gap-2 md:flex-none md:justify-self-end">
        <DropdownMenu v-if="auth.initialized && !auth.isAuthenticated">
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="icon"
              class="h-14 min-w-0 flex-1 flex-col gap-1 rounded-md text-[10px] text-muted-foreground md:h-9 md:w-9 md:flex-none"
              :class="readingLayout ? 'md:border md:bg-card' : undefined"
              aria-label="Тема оформления"
              title="Тема оформления"
            >
              <span class="relative inline-flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center">
                <svg v-show="theme.preference === 'light'" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="absolute inset-0 m-auto h-[1.125rem] w-[1.125rem]">
                  <circle cx="12" cy="12" r="4"/>
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
                </svg>
                <svg v-show="theme.preference === 'dark'" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="absolute inset-0 m-auto h-[1.125rem] w-[1.125rem]">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                </svg>
                <svg v-show="theme.preference === 'system'" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="absolute inset-0 m-auto h-[1.125rem] w-[1.125rem]">
                  <rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>
                </svg>
              </span>
              <span v-if="!readingLayout" class="md:hidden">Тема</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent class="w-auto p-1" :class="{ 'reading-theme': readingLayout }" align="end">
            <DropdownMenuGroup class="flex items-center gap-1">
              <DropdownMenuItem
                v-for="opt in themeOptions"
                :key="opt.value"
                class="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-md p-0"
                :class="theme.preference === opt.value ? 'bg-accent text-foreground' : 'text-muted-foreground'"
                :aria-label="opt.label"
                :title="opt.label"
                @select="setTheme(opt.value)"
              >
                <svg
                  v-if="opt.value === 'light'"
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
                <svg
                  v-else-if="opt.value === 'dark'"
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
                <svg
                  v-else
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="14" x="2" y="3" rx="2" />
                  <line x1="8" x2="16" y1="21" y2="21" />
                  <line x1="12" x2="12" y1="17" y2="21" />
                </svg>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <!-- Голосования (только для авторизованных) -->
        <template v-if="auth.isAuthenticated && hasUserGuilds">
          <PollsDrawer
            v-model:open="pollsDrawerOpen"
            :polls="polls"
            :loading="loadingPolls"
            :unvoted-count="unvotedPollsCount"
            @poll-updated="onPollUpdated"
          />
        </template>
        <!-- События сегодня (только для авторизованных) -->
        <template v-if="auth.isAuthenticated && hasUserGuilds">
          <TodaysEventsDrawer />
        </template>
        <!-- Оповещения (только для авторизованных) -->
        <template v-if="auth.isAuthenticated">
          <NotificationsDrawer
            v-model:open="notificationsDrawerOpen"
            :notifications="notifications"
            :unread-count="unreadCount"
            :loading="loadingNotifications"
            :loading-more="loadingMoreNotifications"
            :has-more="notificationsHasMore"
            :expanded-id="expandedId"
            :deleting-id="deletingNotificationId"
            :bulk-deleting="bulkDeletingNotifications"
            :timezone="auth.user?.timezone"
            @load="loadNotifications"
            @load-more="loadMoreNotifications"
            @notification-click="onNotificationClick"
            @notification-mouse-enter="onNotificationMouseEnter"
            @delete="deleteNotification"
            @delete-many="deleteNotificationsMany"
          />
        </template>
        <!-- Тема: dropdown в стиле shadcn -->
        <!-- Авторизован: по клику на аватар — дропдаун с именем, профиль, выход -->
        <div
          v-if="!auth.initialized"
          class="inline-flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-muted-foreground md:h-9 md:w-9 md:flex-none"
          role="status"
          aria-label="Загрузка пользователя"
        >
          <Spinner class="h-5 w-5" />
          <span class="text-[10px] md:hidden">Загрузка</span>
        </div>
        <template v-else-if="auth.isAuthenticated">
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <HeaderActionButton label="Меню пользователя" caption="Профиль">
                <Avatar
                  :src="auth.user?.avatar_url ?? undefined"
                  :fallback="(auth.user?.name?.slice(0, 2) || '??').toUpperCase()"
                  class="h-6 w-6 cursor-pointer md:h-8 md:w-8"
                />
              </HeaderActionButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent class="w-56" align="end">
              <DropdownMenuLabel class="font-normal">
                <p class="text-sm font-medium">{{ auth.user?.name }}</p>
                <p class="text-xs text-muted-foreground truncate">{{ auth.user?.email }}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem as-child>
                <RouterLink to="/my-characters" class="cursor-pointer">
                  Мои персонажи
                </RouterLink>
              </DropdownMenuItem>
              <DropdownMenuItem v-if="siteContext.game" as-child>
                <RouterLink to="/my-constant-parties" class="cursor-pointer" title="Мои конст пати">
                  Мои КП
                </RouterLink>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <RouterLink to="/my-posts" class="cursor-pointer">
                  Мои посты
                </RouterLink>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <RouterLink to="/profile" class="cursor-pointer">
                  Профиль
                </RouterLink>
              </DropdownMenuItem>
              <DropdownMenuItem class="cursor-pointer text-destructive focus:text-destructive" @select="auth.logout()">
                Выйти
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </template>
        <!-- Не авторизован -->
        <template v-else>
          <RouterLink
            :to="loginLocation(route.name, route.fullPath)"
            :class="readingLayout ? 'md:border md:bg-card' : undefined"
            class="inline-flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md text-[10px] text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 md:h-9 md:w-9 md:flex-none"
            aria-label="Войти"
            title="Войти"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" x2="3" y1="12" y2="12" />
            </svg>
            <span v-if="!readingLayout" class="md:hidden">Войти</span>
          </RouterLink>
        </template>

        <Sheet
          v-model:open="mobileMenuOpen"
          mobile-placement="right"
          class="reading-theme"
        >
          <template #trigger>
            <Button variant="ghost" size="icon" aria-label="Открыть меню" title="Меню" class="h-full min-w-0 flex-1 flex-col gap-1 rounded-md text-[10px] text-muted-foreground md:hidden">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>
              </svg>
              <span v-if="!readingLayout || auth.isAuthenticated" class="leading-4">Меню</span>
            </Button>
          </template>
          <template v-if="hasMobileMenuSidebar" #toolbar-start>
            {{ mobileSheetContextTitle }}
          </template>
          <div
            class="flex min-h-0 flex-1 flex-col gap-4"
            :class="{ 'pt-8': !hasMobileMenuSidebar }"
          >
            <div class="flex shrink-0 flex-col">
              <template v-for="item in navItems" :key="item.to">
                <a
                  v-if="item.external"
                  :href="item.href"
                  class="rounded-md px-3 py-2 text-base font-medium transition-colors hover:bg-muted/50"
                  :class="
                    isNavActive(item.to)
                      ? 'bg-muted text-foreground'
                      : 'text-muted-foreground'
                  "
                  :aria-current="isNavActive(item.to) ? 'page' : undefined"
                  @click="mobileMenuOpen = false"
                >
                  {{ item.label }}
                </a>
                <RouterLink
                  v-else
                  :to="item.to"
                  class="rounded-md px-3 py-2 text-base font-medium transition-colors hover:bg-muted/50"
                  :class="
                    isNavActive(item.to)
                      ? 'bg-muted text-foreground'
                      : 'text-muted-foreground'
                  "
                  :aria-current="isNavActive(item.to) ? 'page' : undefined"
                  @click="mobileMenuOpen = false"
                >
                  {{ item.label }}
                </RouterLink>
              </template>
            </div>
            <template v-if="hasMobileMenuSidebar">
              <Separator class="shrink-0" />
              <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <slot name="mobile-menu-sidebar" :close-menu="closeMobileMenu" />
              </div>
            </template>
          </div>
        </Sheet>
      </div>
    </div>
  </header>
</template>
