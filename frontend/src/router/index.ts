import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type RouterHistory,
} from 'vue-router';
import MainLayout from '@/app/layouts/MainLayout.vue';
import { PERMISSION_ACCESS_ADMIN, PERMISSION_VIEW_POLLS } from '@/shared/api/authApi';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';
import { useRouteLoadingStore } from '@/stores/routeLoading';
import { isHydrating } from '@/ssr/hydrationFlag';
import { pendingShadowClaim } from '@/shared/lib/shadowClaimReturn';
import { getMainSiteOrigin } from '@/shared/lib/mainSiteOriginSsr';

declare module 'vue-router' {
  interface RouteMeta {
    /** Редирект на логин при 401 только если текущая страница для авторизованных */
    requiresAuth?: boolean;
    /** Требуемый permission (slug). Если у пользователя роль Admin — доступ разрешён ко всем (hasPermission в store). */
    permission?: string;
    /** Узкая колонка контента (42rem) + колонка баннера на lg+ */
    contentShell?: boolean;
    /** Общая тема журнала и страниц автора. */
    readingLayout?: boolean;
    /** Показывать промо-баннер GG-HUB в правой колонке (desktop) */
    journalBanner?: boolean;
    guestOnly?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
    /**
     * Короткие ссылки:
     * - /a123 → публичная форма заявки в гильдию (guilds/123/application-form)
     * - /g123 → публичная страница «О гильдии» (guilds/123/info)
     */
    {
      path: '/a:id(\\d+)',
      name: 'guild-application-form-short',
      redirect: (to) => ({ name: 'guild-application-form', params: { id: String(to.params.id) } }),
      meta: { requiresAuth: false },
    },
    {
      path: '/g:id(\\d+)',
      name: 'guild-info-short',
      redirect: (to) => ({ name: 'guild-info', params: { id: String(to.params.id) } }),
      meta: { requiresAuth: false },
    },
    {
      path: '/',
      component: MainLayout,
      children: [
        { path: '', name: 'home', component: () => import('@/pages/home/index.vue'), meta: { journalBanner: true } },
        {
          path: 'login',
          name: 'login',
          component: () => import('@/pages/auth/login/index.vue'),
          meta: { title: 'Вход', guestOnly: true },
        },
        {
          path: 'register',
          name: 'register',
          component: () => import('@/pages/auth/register/index.vue'),
          meta: { title: 'Регистрация', guestOnly: true },
        },
        {
          path: 'forgot-password',
          name: 'forgot-password',
          component: () => import('@/pages/auth/forgot-password/index.vue'),
          meta: { title: 'Восстановление пароля', guestOnly: true },
        },
        {
          path: 'reset-password',
          name: 'reset-password',
          component: () => import('@/pages/auth/reset-password/index.vue'),
          meta: { title: 'Новый пароль', guestOnly: true },
        },
        {
          path: 'claim-character/:characterId(\\d+)',
          name: 'shadow-character-claim',
          component: () => import('@/pages/characters/ShadowCharacterClaim.vue'),
          meta: { title: 'Привязка персонажа', contentShell: true },
        },
        {
          path: 'claim-party-character/:characterId(\\d+)',
          name: 'party-character-claim',
          component: () => import('@/pages/characters/PartyCharacterClaim.vue'),
          meta: { title: 'Привязка персонажа КП', contentShell: true },
        },
        {
          path: 'posts/:postId(\\d+)',
          name: 'global-post-show',
          component: () => import('@/pages/posts/show.vue'),
          meta: { requiresAuth: false, readingLayout: true, contentShell: true, journalBanner: true },
        },
        {
          path: 'guilds',
          name: 'guilds',
          component: () => import('@/pages/guilds/index.vue'),
          meta: { readingLayout: true },
        },
        {
          path: 'applications',
          name: 'user-applications',
          component: () => import('@/pages/applications/index.vue'),
          meta: { requiresAuth: true, title: 'Мои заявки и приглашения', readingLayout: true },
        },
        {
          path: 'guilds/:id/posts',
          name: 'guild-show',
          component: () => import('@/pages/guilds/[id]/index.vue'),
          meta: { requiresAuth: true, title: 'Журнал гильдии', readingLayout: true },
        },
        {
          path: 'guilds/:id/posts/:postId',
          name: 'guild-post-show',
          component: () => import('@/pages/posts/show.vue'),
          meta: { requiresAuth: true, readingLayout: true },
        },
        {
          path: 'guilds/:id/roster/:characterId',
          name: 'guild-roster-member',
          component: () => import('@/pages/guilds/[id]/roster/[characterId].vue'),
          meta: { requiresAuth: true, title: 'Участник гильдии', readingLayout: true },
        },
        {
          path: 'guilds/:id/roster',
          name: 'guild-roster',
          component: () => import('@/pages/guilds/[id]/roster/index.vue'),
          meta: {
            requiresAuth: true,
            title: 'Состав гильдии',
            readingLayout: true,
          },
        },
        {
          path: 'guilds/:id/bank',
          name: 'guild-bank',
          // В некоторых окружениях резолв алиаса '@' + path с `[id]` даёт ошибку поиска модуля.
          // Относительный импорт стабильнее, т.к. идёт от `src/router`.
          component: () => import('../pages/guilds/[id]/bank/index.vue'),
          meta: { requiresAuth: true, title: 'Хранилище гильдии', readingLayout: true },
        },
        {
          path: 'guilds/:id/bank/dkp-history',
          name: 'guild-bank-dkp-history',
          component: () => import('../pages/guilds/[id]/bank/dkp-history/index.vue'),
          meta: { requiresAuth: true, title: 'История ДКП', readingLayout: true },
        },
        {
          path: 'guilds/:id/auction',
          name: 'guild-auction',
          component: () => import('../pages/guilds/[id]/auction/index.vue'),
          meta: { requiresAuth: true, title: 'Аукцион', readingLayout: true },
        },
        {
          path: 'guilds/:id/auction/history',
          name: 'guild-auction-history',
          component: () => import('../pages/guilds/[id]/auction/index.vue'),
          meta: { requiresAuth: true, title: 'История аукциона', readingLayout: true },
        },
        {
          path: 'guilds/:id/auction/lots/:lotId',
          name: 'guild-auction-lot',
          component: () => import('../pages/guilds/[id]/auction/[lotId].vue'),
          meta: { requiresAuth: true, title: 'Лот аукциона', readingLayout: true },
        },
        {
          path: 'guilds/:id/raids',
          name: 'guild-raids',
          component: () => import('@/pages/guilds/[id]/raids/index.vue'),
          meta: { requiresAuth: true, title: 'Рейды | Группы | КП', readingLayout: true },
        },
        {
          path: 'guilds/:id(\\d+)/application-form',
          name: 'guild-application-form',
          component: () => import('@/pages/guilds/[id]/application-form/index.vue'),
          meta: {
            requiresAuth: false,
            title: 'Подать заявку в гильдию',
            readingLayout: true,
          },
        },
        {
          path: 'guilds/:id/applications',
          name: 'guild-applications',
          component: () => import('@/pages/guilds/[id]/applications/index.vue'),
          meta: { requiresAuth: true, title: 'Заявки и приглашения', readingLayout: true },
        },
        {
          path: 'guilds/:id/applications/my/:applicationId',
          name: 'guild-application-my',
          component: () => import('@/pages/guilds/[id]/applications/my/[applicationId].vue'),
          meta: { requiresAuth: true, title: 'Мои заявки и приглашения', readingLayout: true },
        },
        {
          path: 'guilds/:id/applications/:applicationId',
          redirect: (to) => ({
            name: 'guild-application-show',
            params: {
              id: String(to.params.id),
              applicationId: String(to.params.applicationId),
            },
          }),
          meta: { requiresAuth: true },
        },
        {
          path: 'guilds/:id/applications/list/:applicationId',
          name: 'guild-application-show',
          component: () => import('@/pages/guilds/[id]/applications/[applicationId].vue'),
          meta: { requiresAuth: true, title: 'Заявки и приглашения', readingLayout: true },
        },
        {
          path: 'guilds/:id/calendar',
          name: 'guild-calendar',
          component: () => import('@/pages/guilds/[id]/calendar.vue'),
          meta: { requiresAuth: true, title: 'Календарь событий', readingLayout: true },
        },
        {
          path: 'guilds/:id/events',
          name: 'guild-events',
          component: () => import('@/pages/guilds/[id]/events/events.vue'),
          meta: { requiresAuth: true, title: 'События', readingLayout: true },
        },
        {
          path: 'guilds/:id/events/:eventHistoryId',
          name: 'guild-events-show',
          component: () => import('@/pages/guilds/[id]/events/GuildEventPage.vue'),
          meta: { requiresAuth: true, title: 'Событие', readingLayout: true },
        },
        {
          path: 'guilds/:id/events/create',
          name: 'guild-events-create',
          component: () => import('@/pages/guilds/[id]/events/GuildEventPage.vue'),
          meta: { requiresAuth: true, title: 'Новое событие', readingLayout: true },
        },
        {
          path: 'guilds/:id/events/:eventHistoryId/edit',
          name: 'guild-events-edit',
          component: () => import('@/pages/guilds/[id]/events/GuildEventPage.vue'),
          meta: { requiresAuth: true, title: 'Редактирование события', readingLayout: true },
        },
        {
          path: 'guilds/:id/polls',
          name: 'guild-polls',
          component: () => import('@/pages/guilds/[id]/polls/index.vue'),
          meta: { requiresAuth: true, title: 'Голосования', readingLayout: true },
        },
        {
          path: 'guilds/:id/roulette',
          name: 'guild-roulette',
          component: () => import('@/pages/guilds/[id]/roulette/index.vue'),
          meta: { requiresAuth: true, title: 'Рулетка', readingLayout: true },
        },
        {
          path: 'guilds/:id/roles',
          name: 'guild-roles',
          component: () => import('@/pages/guilds/[id]/roles/index.vue'),
          meta: { requiresAuth: true, title: 'Роли и права', readingLayout: true },
        },
        {
          path: 'guilds/:id/activity',
          name: 'guild-activity',
          component: () => import('@/pages/guilds/[id]/activity/index.vue'),
          meta: {
            requiresAuth: true,
            title: 'История гильдии',
            readingLayout: true,
          },
        },
        {
          path: 'guilds/create',
          name: 'guilds-create',
          component: () => import('@/pages/guilds/create/index.vue'),
          meta: { requiresAuth: true, title: 'Создание гильдии', readingLayout: true },
        },
        {
          path: 'guilds/:id/settings',
          name: 'guild-settings',
          component: () => import('@/pages/guilds/[id]/settings/index.vue'),
          meta: { requiresAuth: true, title: 'Настройки гильдии', readingLayout: true },
        },
        {
          path: 'guilds/:id(\\d+)/info',
          name: 'guild-info',
          component: () => import('@/pages/guilds/[id]/info.vue'),
          meta: { requiresAuth: false, title: 'О гильдии', readingLayout: true },
        },
        {
          path: 'games',
          name: 'games',
          component: () => import('@/pages/games/index.vue'),
          meta: { readingLayout: true },
        },
        {
          path: 'profile',
          name: 'profile',
          component: () => import('@/pages/profile/index.vue'),
          meta: { requiresAuth: true, title: 'Профиль', readingLayout: true },
        },
        {
          path: 'feedback',
          name: 'feedback',
          component: () => import('@/pages/feedback/index.vue'),
          meta: { requiresAuth: true, title: 'Обратная связь', readingLayout: true },
        },
        {
          path: 'my-posts',
          name: 'my-posts',
          component: () => import('@/pages/my-posts/index.vue'),
          meta: { requiresAuth: true, title: 'Мои посты', readingLayout: true },
        },
        {
          path: 'my-posts/create',
          name: 'my-posts-create',
          component: () => import('@/pages/my-posts/create/index.vue'),
          meta: { requiresAuth: true, title: 'Новый пост', readingLayout: true },
        },
        {
          path: 'my-posts/:id/edit',
          name: 'my-posts-edit',
          component: () => import('@/pages/my-posts/[id]/edit.vue'),
          meta: { requiresAuth: true, title: 'Редактирование поста', readingLayout: true },
        },
        {
          path: 'my-constant-parties',
          name: 'my-constant-parties',
          component: () => import('@/pages/my-constant-parties/index.vue'),
          meta: {
            requiresAuth: true,
            title: 'Мои КП',
            readingLayout: true,
          },
        },
        {
          path: 'my-constant-parties/create',
          name: 'my-constant-parties-create',
          component: () => import('@/pages/my-constant-parties/create.vue'),
          meta: { requiresAuth: true, title: 'Новая КП', contentShell: true },
        },
        {
          path: 'constant-parties/:id',
          name: 'constant-party-show',
          component: () => import('@/pages/constant-parties/[id]/index.vue'),
          meta: {
            requiresAuth: true,
            title: 'Конст пати',
            readingLayout: true,
          },
        },
        {
          path: 'change-password',
          redirect: { name: 'profile' },
        },
        {
          path: 'characters',
          name: 'game-characters',
          component: () => import('@/pages/characters/game-list.vue'),
          meta: { requiresAuth: true, title: 'Персонажи', readingLayout: true },
        },
        {
          path: 'characters/:id',
          name: 'game-character-show',
          component: () => import('@/pages/characters/[id]/show.vue'),
          meta: { requiresAuth: true, title: 'Профиль персонажа', readingLayout: true },
        },
        {
          path: 'my-characters',
          name: 'my-characters',
          component: () => import('@/pages/characters/index.vue'),
          meta: { title: 'Ваши персонажи', readingLayout: true },
        },
        {
          path: 'my-characters/create',
          name: 'my-characters-create',
          component: () => import('@/pages/characters/CharacterEditorPage.vue'),
          meta: { requiresAuth: true, title: 'Новый персонаж', readingLayout: true },
        },
        {
          path: 'my-characters/:id/edit',
          name: 'my-characters-edit',
          component: () => import('@/pages/characters/CharacterEditorPage.vue'),
          props: route => ({ characterId: String(route.params.id) }),
          meta: { requiresAuth: true, title: 'Редактирование персонажа', readingLayout: true },
        },
        { path: 'guild', name: 'guild', component: () => import('@/pages/guild/index.vue') },
        {
          path: 'admin/journal',
          name: 'admin-journal',
          component: () => import('@/pages/admin/journal/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/landing-cta',
          name: 'admin-landing-cta',
          component: () => import('@/pages/admin/landing-cta/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Клики лендинга' },
        },
        {
          path: 'admin/feedback',
          name: 'admin-feedback',
          component: () => import('@/pages/admin/feedback/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Обращения' },
        },
        {
          path: 'admin/polls',
          name: 'admin-polls',
          component: () => import('@/pages/admin/polls/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_VIEW_POLLS, title: 'Голосования' },
        },
        {
          path: 'admin/comments',
          name: 'admin-comments',
          component: () => import('@/pages/admin/comments/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Комментарии к постам' },
        },
        {
          path: 'admin/application-comments',
          name: 'admin-application-comments',
          component: () => import('@/pages/admin/application-comments/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Комментарии к заявкам' },
        },
        {
          path: 'admin/posts/:id',
          name: 'admin-post-show',
          component: () => import('@/pages/admin/posts/[id].vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/users',
          name: 'admin-users',
          component: () => import('@/pages/admin/users/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/characters',
          name: 'admin-characters',
          component: () => import('@/pages/admin/characters/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Персонажи' },
        },
        {
          path: 'admin/testing',
          name: 'admin-testing',
          component: () => import('@/pages/admin/testing/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN, title: 'Тестирование' },
        },
        {
          path: 'admin/users/:id',
          name: 'admin-users-show',
          component: () => import('@/pages/admin/users/[id]/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/roles',
          name: 'admin-roles',
          component: () => import('@/pages/admin/roles/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permissions',
          name: 'admin-permissions',
          component: () => import('@/pages/admin/permissions/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/tags',
          name: 'admin-tags',
          component: () => import('@/pages/admin/tags/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/tags/create',
          name: 'admin-tags-create',
          component: () => import('@/pages/admin/tags/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/tags/:id/edit',
          name: 'admin-tags-edit',
          component: () => import('@/pages/admin/tags/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permission-groups',
          name: 'admin-permission-groups',
          component: () => import('@/pages/admin/permission-groups/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permission-groups/create',
          name: 'admin-permission-groups-create',
          component: () => import('@/pages/admin/permission-groups/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permission-groups/:id/edit',
          name: 'admin-permission-groups-edit',
          component: () => import('@/pages/admin/permission-groups/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permissions',
          name: 'admin-guild-permissions',
          component: () => import('@/pages/admin/guild-permissions/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permissions/create',
          name: 'admin-guild-permissions-create',
          component: () => import('@/pages/admin/guild-permissions/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permissions/:id/edit',
          name: 'admin-guild-permissions-edit',
          component: () => import('@/pages/admin/guild-permissions/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permission-groups',
          name: 'admin-guild-permission-groups',
          component: () => import('@/pages/admin/guild-permission-groups/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permission-groups/create',
          name: 'admin-guild-permission-groups-create',
          component: () => import('@/pages/admin/guild-permission-groups/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/guild-permission-groups/:id/edit',
          name: 'admin-guild-permission-groups-edit',
          component: () => import('@/pages/admin/guild-permission-groups/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permissions/create',
          name: 'admin-permissions-create',
          component: () => import('@/pages/admin/permissions/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/permissions/:id/edit',
          name: 'admin-permissions-edit',
          component: () => import('@/pages/admin/permissions/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/roles/create',
          name: 'admin-roles-create',
          component: () => import('@/pages/admin/roles/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/roles/:id/edit',
          name: 'admin-roles-edit',
          component: () => import('@/pages/admin/roles/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/games',
          name: 'admin-games',
          component: () => import('@/pages/admin/games/index.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/games/create',
          name: 'admin-games-create',
          component: () => import('@/pages/admin/games/create.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        {
          path: 'admin/games/:id/edit',
          name: 'admin-games-edit',
          component: () => import('@/pages/admin/games/edit.vue'),
          meta: { requiresAuth: true, permission: PERMISSION_ACCESS_ADMIN },
        },
        /** Явный URL для программного «не найдено» (catch-all без params даёт `/` → конфликт с home). */
        {
          path: '404',
          name: 'page-not-found',
          component: () => import('@/pages/not-found/index.vue'),
          meta: { title: 'Страница не найдена' },
        },
        {
          path: ':pathMatch(.*)*',
          name: 'not-found',
          component: () => import('@/pages/not-found/index.vue'),
          meta: { title: 'Страница не найдена' },
        },
      ],
    },
  ];

export function createRouterInstance(history: RouterHistory) {
  const router = createRouter({
    history,
    routes,
    scrollBehavior(to, _from, savedPosition) {
      if (savedPosition) {
        return savedPosition;
      }

      if (to.hash && to.name !== 'shadow-character-claim' && to.name !== 'party-character-claim') {
        return {
          el: to.hash,
        };
      }

      return {
        top: 0,
        left: 0,
      };
    },
  });

  router.beforeEach(async (to, from) => {
    const routeLoading = useRouteLoadingStore();
    const auth = useAuthStore();
    const siteContext = useSiteContextStore();

    if (to.name === 'home') {
      const claimPath = pendingShadowClaim();
      if (claimPath && (auth.isAuthenticated || await auth.fetchUser())) {
        return claimPath;
      }
    }

    if (isHydrating()) {
      return;
    }

    const queryOnlyChange = from.name === to.name && from.path === to.path;
    if (!queryOnlyChange) {
      routeLoading.setLoading(true);
    }

    const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
    const requiredPermission = to.meta.permission as string | undefined;

    // Для главной и прочих публичных страниц не блокируем навигацию запросом пользователя.
    // Контекст сайта нужен всегда (определяет mode/subdomain/game).
    if (typeof window !== 'undefined') {
      const host = window.location.host;
      const isOnAdminSubdomain = host.startsWith('admin.');
      const shouldFetchUserNow = requiresAuth || !!requiredPermission || isOnAdminSubdomain;

      if (shouldFetchUserNow) {
        await Promise.all([siteContext.fetchContext(), auth.fetchUser()]);
      } else {
        await siteContext.fetchContext();
        const runIdle =
          (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => void })
            .requestIdleCallback;
        const schedule = (cb: () => void) => {
          if (runIdle) return runIdle(cb, { timeout: 2500 });
          return window.setTimeout(cb, 0);
        };
        schedule(() => {
          if (!auth.loading && !auth.initialized) {
            void auth.fetchUser();
          }
        });
      }
    } else {
      // SSR: в процессе рендера лучше иметь консистентные данные для protected routes.
      await siteContext.fetchContext();
      if (requiresAuth || !!requiredPermission) {
        await auth.fetchUser();
      }
    }

    // Админ-субдомен доступен пользователям с правом «Администрирование» или «Просматривать голосования».
    if (typeof window !== 'undefined') {
      const host = window.location.host;
      const isOnAdminSubdomain = host.startsWith('admin.');
      const canAccessAdmin =
        auth.hasPermission(PERMISSION_ACCESS_ADMIN) || auth.hasPermission(PERMISSION_VIEW_POLLS);
      if (isOnAdminSubdomain && !canAccessAdmin) {
        const mainHost = host.replace(/^admin\./, '');
        window.location.href = `${window.location.protocol}//${mainHost}/`;
        return false;
      }
    }

    if (typeof window !== 'undefined' && to.name === 'games' && siteContext.isGameSubdomain) {
      window.location.href = `${getMainSiteOrigin()}/games`;
      return false;
    }

    if (to.meta.guestOnly && auth.isAuthenticated) {
      return { path: '/', replace: true };
    }
    if (requiredPermission && auth.isAuthenticated && !auth.hasPermission(requiredPermission)) {
      return { path: '/', replace: true };
    }
    if (requiresAuth && !auth.isAuthenticated) {
      return { path: '/login', query: { redirect: to.fullPath }, replace: true };
    }
  });

  router.afterEach((to, from) => {
    useRouteLoadingStore().setLoading(false);
    if (typeof document === 'undefined') {
      return;
    }
    // Заголовок вкладки: главная задаёт свой title через usePageSeo на лендинге
    if (to.name === 'home' || to.path === from.path) {
      return;
    }
    const metaTitle = to.meta.title as string | undefined;
    document.title = metaTitle ? `${metaTitle} — gg-hub` : 'gg-hub';
  });

  return router;
}
