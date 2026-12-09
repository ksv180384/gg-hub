<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { Spinner } from '@/shared/ui';
import { useRouteLoadingStore } from '@/stores/routeLoading';
import { Header } from '@/widgets/header';
import { GameSidebar, GameSidebarContent } from '@/widgets/game-sidebar';
import GgHubJournalBanner from '@/widgets/journal-promo/GgHubJournalBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';

const auth = useAuthStore();
const siteContext = useSiteContextStore();
const routeLoading = useRouteLoadingStore();
const route = useRoute();

// Боковое меню доступно на игровом субдомене (Персонажи, Гильдия) и на админ-субдомене (Управление),
// но показывается только для авторизованных пользователей (включая мобильную версию).
const sidebarAvailable = computed(() => siteContext.isGameSubdomain || siteContext.isAdmin);
const showSidebar = computed(() => auth.isAuthenticated && sidebarAvailable.value);

const isGameJournal = computed(() => route.name === 'home' && siteContext.isGameSubdomain);
const readingLayout = computed(() => isGameJournal.value || route.meta.readingLayout === true);
const useContentShell = computed(() => route.meta.contentShell === true);

const showJournalBanner = computed(() => route.meta.journalBanner === true);
const useLandingFooter = computed(
  () => siteContext.mode === 'main' && (route.name === 'home' || route.meta.guestOnly === true),
);
</script>

<template>
  <div
    class="[--header-bar-height:3.5rem] md:[--sticky-header-offset:calc(var(--header-bar-height)+1px)]"
    :class="[
      'min-h-svh flex flex-col bg-background',
      auth.isAuthenticated && 'pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0',
      auth.initialized && !auth.isAuthenticated && 'max-md:[--sticky-header-offset:calc(var(--header-bar-height)+1px)]',
      useLandingFooter && 'landing-page',
      readingLayout && 'reading-theme',
    ]"
  >
    <Header :mobile-menu-sidebar-visible="showSidebar">
      <template #mobile-menu-sidebar="{ closeMenu }">
        <GameSidebarContent
          embedded
          suppress-embedded-heading
          @navigate="closeMenu"
        />
      </template>
    </Header>
    <div class="flex min-h-0 flex-1 items-stretch">
      <GameSidebar v-if="showSidebar" />
      <main class="relative min-h-0 flex-1 min-w-0">
        <Transition
          enter-active-class="ease-out duration-200"
          enter-from-class="opacity-0"
          enter-to-class="opacity-100"
          leave-active-class="ease-in duration-150"
          leave-from-class="opacity-100"
          leave-to-class="opacity-0"
        >
          <div
            v-show="routeLoading.isLoading"
            class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-background/95 backdrop-blur-sm"
            aria-live="polite"
            :aria-busy="routeLoading.isLoading"
          >
            <Spinner />
            <p class="text-sm text-muted-foreground">Загрузка…</p>
          </div>
        </Transition>
        <div :class="useContentShell ? 'container py-6 md:py-8' : undefined">
          <div
            :class="
              useContentShell
                ? 'flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-4'
                : undefined
            "
          >
            <div :class="useContentShell ? 'min-w-0' : undefined">
              <RouterView />
              <GgHubJournalBanner
                v-if="showJournalBanner && route.name !== 'home'"
                variant="mobile"
                class="mt-8"
              />
            </div>
            <GgHubJournalBanner
              v-if="useContentShell && showJournalBanner"
              variant="desktop"
            />
          </div>
        </div>
      </main>
    </div>
    <footer class="landing-home-footer relative overflow-hidden border-t border-border/60" aria-label="Подвал страницы">
      <div
        class="container relative z-[1] grid grid-cols-1 items-center gap-8 py-10 md:grid-cols-[1fr_auto_1fr] md:gap-6 md:py-12"
      >
        <div
          class="text-center text-sm leading-relaxed text-foreground md:justify-self-start md:text-left"
        >
          <p class="font-medium">Платформа для развития игровых сообществ</p>
          <p class="mt-1 text-muted-foreground">© 2026 GG-HUB</p>
          <nav aria-label="Правовая информация" class="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-2 md:justify-start">
            <a href="/legal/privacy.html" class="underline">Политика обработки данных</a>
            <a href="/legal/terms.html" class="underline">Условия использования</a>
            <a href="#cookie-settings" class="underline">Настройки cookies</a>
          </nav>
          <p class="mt-1 text-muted-foreground">
            Email:
            <a
              class="text-foreground underline-offset-4 hover:underline"
              href="mailto:support@gg-hub.ru"
            >
              support@gg-hub.ru
            </a>
          </p>
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/feedback"
            class="mt-1 inline-block underline underline-offset-4"
          >
            Обратная связь
          </RouterLink>
        </div>
        <div class="hidden md:block" aria-hidden="true" />
      </div>
    </footer>
  </div>
</template>

<style>
.landing-page .landing-home-footer {
  border-color: #344240;
  background: #182524;
  color: #f0f3ee;
}

.landing-page .landing-home-footer .text-muted-foreground {
  color: #bbc8bf;
}

.landing-page .landing-home-footer .text-foreground,
.landing-page .landing-home-footer a {
  color: inherit;
}

.landing-page .landing-home-footer a:hover {
  color: #f4d398;
}
</style>
