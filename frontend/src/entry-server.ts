import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createPinia, type Pinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { createRouterInstance } from './router';
import { setActiveRouter } from '@/router/activeRouter';
import { useThemeStore } from '@/stores/theme';
import { setupSsrHttpInterceptors } from '@/shared/api/http-interceptors-ssr';
import {
  computeMainSiteOriginForSsr,
  computeRequestOriginForSsr,
  mainSiteOriginSsrKey,
} from '@/shared/lib/mainSiteOriginSsr';
import { ssrRequestContext } from './ssr/requestContext';
import '@/assets/main.css';
import '@cyhnkckali/vue3-color-picker/dist/style.css';
import { buildPageSeoHead, type PageSeoOptions } from '@/shared/lib/usePageSeo';
import { postsApi } from '@/shared/api/postsApi';
import { guildsApi } from '@/shared/api/guildsApi';
import { gamesApi } from '@/shared/api/gamesApi';
import {
  buildGameJournalSeo,
  buildGamesCatalogSeo,
  buildGuildApplicationSeo,
  buildGuildDirectorySeo,
  buildGuildInfoSeo,
  buildPostSeo,
} from '@/seo/publicPageSeo';
import { useSiteContextStore } from '@/stores/siteContext';
import { useSsrPageDataStore } from '@/stores/ssrPageData';

export interface SsrRenderOptions {
  cookie?: string;
  host?: string;
  protocol?: string;
}

export interface SsrRenderResult {
  html: string;
  piniaState: Record<string, unknown>;
  head?: string;
  statusCode?: number;
  staticError?: boolean;
  redirectStatusCode?: number;
  /**
   * Если в ходе router.beforeEach произошёл редирект на другой путь — сюда попадает
   * целевой fullPath. Сервер должен отдать HTTP 302, иначе на клиенте случится
   * hydration mismatch (SSR нарисовал одну страницу, клиент пытается нарисовать другую по текущему URL).
   */
  redirect?: string;
}

type RouteSeoOptions = PageSeoOptions & {
  redirect?: string;
  redirectStatusCode?: number;
};


async function resolveRouteSeo(url: string, origin: string, pinia: Pinia): Promise<RouteSeoOptions | undefined> {
  const siteContext = useSiteContextStore(pinia);
  const pageData = useSsrPageDataStore(pinia);
  const path = url.split('?')[0] ?? url;
  if (path === '/' || path === '') {
    const game = siteContext.game;
    if (!siteContext.isGameSubdomain || !game) {
      if (siteContext.mode === 'main') {
        // Ссылки на каталоги игр нужны в первом HTML. При сбое клиент повторит запрос.
        const games = await gamesApi.getGamesCatalog().catch(() => null);
        pageData.setGamesCatalog(games);
      }
      return undefined;
    }
    pageData.setJournalPosts(await postsApi.getGlobalJournalPosts(game.id));
    return buildGameJournalSeo(game.name, origin);
  }

  if (path === '/guilds' || path === '/guilds/') {
    return buildGuildDirectorySeo(siteContext.game, origin);
  }

  if (path === '/games' || path === '/games/') {
    const games = await gamesApi.getGamesCatalog();
    pageData.setGamesCatalog(games);
    return buildGamesCatalogSeo(games, origin);
  }

  const guildInfoMatch = path.match(/^\/guilds\/(\d+)\/info\/?$/);
  if (guildInfoMatch?.[1]) {
    const guildId = Number(guildInfoMatch[1]);
    if (Number.isFinite(guildId)) {
      const guild = await guildsApi.getGuild(guildId);
      pageData.setGuildInfo(guild);
      return buildGuildInfoSeo(guild, origin);
    }
  }

  const applicationFormMatch = path.match(/^\/guilds\/(\d+)\/application-form\/?$/);
  if (applicationFormMatch?.[1]) {
    const guildId = Number(applicationFormMatch[1]);
    if (Number.isFinite(guildId)) {
      const formData = await guildsApi.getGuildApplicationForm(guildId);
      pageData.setGuildApplicationForm(formData);
      return buildGuildApplicationSeo(formData, origin);
    }
  }

  const match = path.match(/^\/posts\/(\d+)\/?$/);
  if (!match) return undefined;
  const idRaw = match[1];
  if (!idRaw) return undefined;
  const postId = Number(idRaw);
  if (!Number.isFinite(postId)) return undefined;

  const post = await postsApi.getGlobalPost(postId);
  pageData.setGlobalPost(post);
  const seo = buildPostSeo(post, origin);
  if (new URL(seo.canonicalUrl).origin !== origin) {
    return { ...seo, redirect: seo.canonicalUrl, redirectStatusCode: 301 };
  }
  return seo;
}

/**
 * Рендер приложения на сервере (вызов внутри AsyncLocalStorage с cookie/host).
 */
export async function render(url: string, opts: SsrRenderOptions): Promise<SsrRenderResult> {
  setupSsrHttpInterceptors();

  return ssrRequestContext.run(
    { cookie: opts.cookie, host: opts.host, protocol: opts.protocol },
    async () => {
      const pinia = createPinia();
      const router = createRouterInstance(createMemoryHistory(import.meta.env.BASE_URL));
      setActiveRouter(router);

      const app = createSSRApp(App);
      app.provide(mainSiteOriginSsrKey, computeMainSiteOriginForSsr({ host: opts.host, protocol: opts.protocol }));
      app.use(pinia);
      app.use(router);

      const theme = useThemeStore(pinia);
      theme.init();

      await router.push(url);
      await router.isReady();

      const requestedFullPath = router.resolve(url).fullPath;
      const resolvedFullPath = router.currentRoute.value.fullPath;
      if (resolvedFullPath !== requestedFullPath) {
        setActiveRouter(null);
        return { html: '', piniaState: {}, redirect: resolvedFullPath };
      }

      const routeName = router.currentRoute.value.name;
      const siteContext = useSiteContextStore(pinia);
      if (routeName === 'games' && siteContext.isGameSubdomain) {
        setActiveRouter(null);
        return {
          html: '',
          piniaState: {},
          redirect: `${computeMainSiteOriginForSsr({ host: opts.host, protocol: opts.protocol })}${resolvedFullPath}`,
        };
      }

      const origin = computeRequestOriginForSsr({ host: opts.host, protocol: opts.protocol });
      let routeSeo: RouteSeoOptions | undefined;
      try {
        routeSeo = await resolveRouteSeo(url, origin, pinia);
      } catch (error) {
        const status = (error as { status?: number })?.status;
        const missing = status === 404 || status === 403;
        const message = missing ? 'Страница не найдена' : 'Страница временно недоступна';
        const statusCode = missing ? 404 : 503;
        setActiveRouter(null);
        return {
          statusCode,
          staticError: true,
          html: `<main><h1>${message}</h1><a href="/">На главную</a></main>`,
          head: buildPageSeoHead({
            title: `${message} — GG Hub`,
            description: message,
            canonicalUrl: new URL(router.currentRoute.value.path, origin).href,
            robots: 'noindex, follow',
          }),
          piniaState: {},
        };
      }
      if (routeSeo?.redirect) {
        setActiveRouter(null);
        return {
          html: '',
          piniaState: {},
          redirect: routeSeo.redirect,
          redirectStatusCode: routeSeo.redirectStatusCode,
        };
      }
      const ssrContext: { pageSeo?: PageSeoOptions; statusCode?: number } = {};
      const html = await renderToString(app, ssrContext);
      const piniaState = pinia.state.value as Record<string, unknown>;
      const pageSeo = ssrContext.pageSeo ?? routeSeo;
      const statusCode =
        ssrContext.statusCode ?? (routeName === 'not-found' || routeName === 'page-not-found' ? 404 : 200);
      const head = statusCode === 404
        ? buildPageSeoHead({
            title: 'Страница не найдена — GG Hub',
            description: 'Страница не найдена.',
            canonicalUrl: origin + router.currentRoute.value.path,
            robots: 'noindex, follow',
          })
        : pageSeo && buildPageSeoHead(pageSeo);

      setActiveRouter(null);

      return { html, piniaState, head, statusCode };
    },
  );
}
