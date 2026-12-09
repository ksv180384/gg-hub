<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Gamepad2, House, LogIn, Menu, Monitor, Moon, Shield, Sun } from '@lucide/vue';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Separator,
  Sheet,
  SiteLogo,
  Spinner,
} from '@/shared/ui';
import HeaderAccountMenu from './HeaderAccountMenu.vue';
import HeaderThemeChoices from './HeaderThemeChoices.vue';
import { useAuthStore } from '@/stores/auth';
import { loginLocation } from '@/shared/lib/shadowClaimReturn';
import { useSiteContextStore } from '@/stores/siteContext';
import { useThemeStore } from '@/stores/theme';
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
}

const props = defineProps<Props>();

const route = useRoute();
const loginTarget = computed(() =>
  route.meta.guestOnly ? { name: 'login' } : loginLocation(route.name, route.fullPath),
);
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
const notificationsError = ref('');
const notificationActionError = ref('');
let notificationListVersion = 0;
const notificationsHasMore = ref(false);
const notificationsPerPage = ref(1);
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
    removeNotifications(ids);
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
const pollsError = ref('');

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
  const version = ++notificationListVersion;
  loadingNotifications.value = true;
  notificationsError.value = '';
  notificationActionError.value = '';
  try {
    const { data, unreadCount: count, hasMore, perPage } = await notificationsApi.getList(1);
    if (version !== notificationListVersion) return;
    notifications.value = data;
    unreadCount.value = count;
    notificationsHasMore.value = hasMore;
    notificationsPerPage.value = perPage;
  } catch {
    if (version === notificationListVersion) notificationsError.value = 'Не удалось загрузить оповещения.';
  } finally {
    if (version === notificationListVersion) loadingNotifications.value = false;
  }
}

async function loadMoreNotifications() {
  if (!notificationsHasMore.value || loadingMoreNotifications.value || loadingNotifications.value) return;
  const version = notificationListVersion;
  notificationActionError.value = '';
  loadingMoreNotifications.value = true;
  try {
    // Deleting a notification moves the following rows up a page.
    const nextPage = Math.floor(notifications.value.length / notificationsPerPage.value) + 1;
    const { data, unreadCount: count, hasMore } = await notificationsApi.getList(nextPage);
    if (version !== notificationListVersion) return;
    const loadedIds = new Set(notifications.value.map(item => item.id));
    notifications.value.push(...data.filter(item => !loadedIds.has(item.id)));
    unreadCount.value = count;
    notificationsHasMore.value = hasMore;
  } catch {
    if (version === notificationListVersion) notificationActionError.value = 'Не удалось загрузить следующие оповещения.';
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
  pollsError.value = '';
  try {
    const gameId = siteContext.game?.id ?? null;
    polls.value = await guildsApi.getUserPolls(gameId);
  } catch {
    pollsError.value = 'Не удалось загрузить голосования.';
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
    notificationListVersion++;
    loadingNotifications.value = false;
    notifications.value = [];
    unreadCount.value = 0;
  }
}, { immediate: true });

function onNotificationClick(n: NotificationItem) {
  expandedId.value = expandedId.value === n.id ? null : n.id;
  if (expandedId.value === n.id) void markNotificationRead(n);
}

const markingRead = new Set<number>();
async function markNotificationRead(n: NotificationItem) {
  if (n.read_at || markingRead.has(n.id)) return;
  markingRead.add(n.id);
  try {
    const updated = await notificationsApi.markAsRead(n.id);
    const item = notifications.value.find(x => x.id === n.id);
    if (item && !item.read_at) {
      item.read_at = updated.read_at || new Date().toISOString();
      unreadCount.value = Math.max(0, unreadCount.value - 1);
    }
  } catch {
    // Leave the notification unread so it can be retried.
  } finally {
    markingRead.delete(n.id);
  }
}

function removeNotifications(ids: number[]) {
  const removed = new Set(ids);
  const removedUnread = notifications.value.filter(item => removed.has(item.id) && !item.read_at).length;
  notifications.value = notifications.value.filter(item => !removed.has(item.id));
  unreadCount.value = Math.max(0, unreadCount.value - removedUnread);
  if (!notifications.value.length && notificationsDrawerOpen.value) void loadMoreNotifications();
}

async function deleteNotification(id: number) {
  if (deletingNotificationId.value !== null) return;
  deletingNotificationId.value = id;
  notificationActionError.value = '';
  try {
    await notificationsApi.delete(id);
    removeNotifications([id]);
  } catch {
    notificationActionError.value = 'Не удалось удалить оповещение.';
  } finally {
    deletingNotificationId.value = null;
  }
}

async function deleteNotificationsMany(ids: number[]) {
  if (bulkDeletingNotifications.value) return;
  const clean = ids.filter((id) => Number.isFinite(id) && id > 0);
  if (clean.length === 0) return;
  bulkDeletingNotifications.value = true;
  notificationActionError.value = '';
  try {
    const removed = await notificationsApi.deleteMany(clean);
    removeNotifications(removed);
  } catch {
    notificationActionError.value = 'Не удалось удалить выбранные оповещения.';
  } finally {
    bulkDeletingNotifications.value = false;
  }
}

const themeIcons = { light: Sun, dark: Moon, system: Monitor };

watch(
  () => route.path,
  () => {
    mobileMenuOpen.value = false;
  }
);

const mainSiteHref = computed(() => `${getMainSiteOrigin(mainSiteOriginFromSsr)}/`);
const gamesHref = computed(() => `${getMainSiteOrigin(mainSiteOriginFromSsr)}/games`);

const navItems = computed(() => [
  { to: '/', label: 'Главная', icon: House },
  { to: '/guilds', label: 'Гильдии', icon: Shield },
  { to: '/games', href: gamesHref.value, label: 'Игры', icon: Gamepad2, external: true },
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
  <div
    v-if="auth.isAuthenticated"
    class="reading-theme site-masthead flex h-[calc(var(--header-bar-height)+1px)] items-center border-b px-3 md:hidden"
  >
    <a :href="mainSiteHref" aria-label="GG-HUB" class="inline-flex min-h-11 items-center rounded-md">
      <SiteLogo :size="40" />
    </a>
  </div>
  <header
    class="site-masthead reading-theme z-40 w-full md:sticky md:top-0 md:bottom-auto md:z-20 md:border-t-0 md:border-b md:pb-0"
    :class="[
      auth.isAuthenticated ? 'fixed inset-x-0 bottom-0 border-t pb-[env(safe-area-inset-bottom)]' : 'border-b',
      auth.initialized && !auth.isAuthenticated && 'sticky top-0',
    ]"
  >
    <div
      class="masthead-inner flex items-center justify-between gap-2 px-3 md:grid md:h-(--header-bar-height) md:grid-cols-[1fr_auto_1fr] md:gap-4 md:px-6"
      :class="auth.isAuthenticated ? 'h-16' : 'h-(--header-bar-height)'"
    >
      <a
        :href="mainSiteHref"
        aria-label="GG-HUB"
        class="w-fit shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-ring md:inline-flex"
        :class="auth.isAuthenticated ? 'hidden' : 'inline-flex'"
      >
        <SiteLogo :size="40" />
      </a>
      <nav
        class="masthead-nav hidden items-center justify-self-center gap-0.5 rounded-full p-1 md:flex"
        aria-label="Основная навигация"
      >
        <template v-for="item in navItems" :key="item.to">
          <a
            v-if="item.external"
            :href="item.href"
            class="masthead-link"
            :aria-current="isNavActive(item.to) ? 'page' : undefined"
          >
            <component :is="item.icon" aria-hidden="true" />
            {{ item.label }}
          </a>
          <RouterLink
            v-else
            :to="item.to"
            class="masthead-link"
            :aria-current="isNavActive(item.to) ? 'page' : undefined"
          >
            <component :is="item.icon" aria-hidden="true" />
            {{ item.label }}
          </RouterLink>
        </template>
      </nav>
      <div
        class="flex min-w-0 items-center justify-end md:h-auto md:w-fit md:justify-self-end md:gap-1"
        :class="auth.isAuthenticated ? 'h-full w-full justify-around' : 'gap-1.5'"
      >
        <DropdownMenu v-if="auth.initialized && !auth.isAuthenticated">
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="icon"
              class="masthead-tool"
              aria-label="Тема оформления"
              title="Тема оформления"
            >
              <component :is="themeIcons[theme.preference]" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            :side-offset="8"
            :collision-padding="8"
            class="reading-theme w-64 max-w-[calc(100vw-1rem)] rounded-2xl"
          >
            <HeaderThemeChoices />
          </DropdownMenuContent>
        </DropdownMenu>
        <!-- Голосования (только для авторизованных) -->
        <template v-if="auth.isAuthenticated && hasUserGuilds">
          <PollsDrawer
            v-model:open="pollsDrawerOpen"
            :polls="polls"
            :loading="loadingPolls"
            :error="pollsError"
            :unvoted-count="unvotedPollsCount"
            @retry="loadPolls"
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
            :error="notificationsError"
            :action-error="notificationActionError"
            :loading-more="loadingMoreNotifications"
            :has-more="notificationsHasMore"
            :expanded-id="expandedId"
            :deleting-id="deletingNotificationId"
            :bulk-deleting="bulkDeletingNotifications"
            :timezone="auth.user?.timezone"
            @load="loadNotifications"
            @load-more="loadMoreNotifications"
            @notification-click="onNotificationClick"
            @read="markNotificationRead"
            @delete="deleteNotification"
            @delete-many="deleteNotificationsMany"
          />
        </template>
        <div
          v-if="!auth.initialized"
          class="hidden size-10 place-items-center text-muted-foreground md:grid"
          role="status"
          aria-label="Загрузка пользователя"
        >
          <Spinner class="size-5" />
        </div>
        <template v-else-if="auth.isAuthenticated">
          <span class="mx-1.5 hidden h-5 w-px bg-border md:block" aria-hidden="true" />
          <HeaderAccountMenu />
        </template>
        <Button v-else as-child size="icon" class="masthead-tool masthead-login">
          <RouterLink :to="loginTarget" aria-label="Войти" title="Войти">
            <LogIn aria-hidden="true" />
          </RouterLink>
        </Button>

        <Sheet
          v-if="auth.initialized"
          v-model:open="mobileMenuOpen"
          mobile-placement="right"
          class="reading-theme"
        >
          <template #trigger>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Открыть меню"
              title="Меню"
              class="md:hidden"
              :class="auth.isAuthenticated
                ? 'h-full min-w-0 flex-1 flex-col gap-1 rounded-xl text-[10px] font-medium'
                : 'masthead-tool'"
            >
              <span class="inline-flex size-6 items-center justify-center">
                <Menu class="size-5!" aria-hidden="true" />
              </span>
              <span v-if="auth.isAuthenticated" class="leading-4">Меню</span>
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

<style scoped>
.site-masthead {
  background-color: color-mix(in srgb, var(--card) 95%, transparent);
  border-color: color-mix(in srgb, var(--border) 80%, transparent);
  backdrop-filter: blur(16px);
}

.landing-page .site-masthead {
  background-color: color-mix(in srgb, var(--card) 92%, #c6a465);
  border-color: color-mix(in srgb, var(--border) 66%, #b69a68);
}

.landing-page .masthead-inner {
  max-width: 88rem;
  margin-inline: auto;
}

.masthead-nav {
  background-color: color-mix(in srgb, var(--muted) 65%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border) 60%, transparent);
}

.masthead-link {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  color: var(--muted-foreground);
  font-size: 0.875rem;
  font-weight: 550;
  line-height: 1.25rem;
}

.masthead-link svg {
  width: 0.95rem;
  height: 0.95rem;
}

.masthead-link:hover,
.masthead-link:focus-visible {
  background-color: var(--muted);
  color: var(--foreground);
}

.masthead-link[aria-current="page"] {
  background-color: var(--card);
  color: var(--foreground);
  box-shadow: 0 1px 3px #0002, inset 0 0 0 1px var(--border);
}

.masthead-tool {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
}

.masthead-login {
  background-color: var(--foreground);
  color: var(--card);
}

.masthead-login:hover {
  background-color: color-mix(in srgb, var(--foreground) 88%, var(--card));
}

@media (min-width: 48rem) {
  .masthead-tool {
    width: 2.25rem;
    height: 2.25rem;
  }
}
</style>
