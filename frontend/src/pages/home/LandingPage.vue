<script setup lang="ts">
import { computed, inject } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, ArrowUpRight, Gamepad2 } from '@lucide/vue';
import { useGamesCatalog } from '@/features/games-catalog';
import { recordLandingCtaClick, type LandingCtaButton } from '@/shared/api/landingApi';
import { getSiteOrigin, usePageSeo } from '@/shared/lib/usePageSeo';
import { getGameSiteUrl } from '@/shared/lib/gameSiteUrl';
import { mainSiteOriginSsrKey } from '@/shared/lib/mainSiteOriginSsr';
import { getGuildDirectoryCopy } from '@/seo/publicPageSeo';
import { useAuthStore } from '@/stores/auth';
import {
  buildHomeCanonicalUrl,
  buildHomeJsonLdGraph,
  HOME_PAGE_SEO_DESCRIPTION,
  HOME_PAGE_SEO_TITLE,
  resolveOgImageUrl,
} from '@/seo/homePageSeo';
import LandingAudiences from './LandingAudiences.vue';
import LandingCamp from './LandingCamp.vue';
import LandingFaq from './LandingFaq.vue';
import LandingGettingStarted from './LandingGettingStarted.vue';
import LandingShadowCharacters from './LandingShadowCharacters.vue';

const siteOrigin = inject(mainSiteOriginSsrKey, getSiteOrigin());
const canonicalUrl = buildHomeCanonicalUrl(siteOrigin);

const ogImageEnv = (import.meta.env.VITE_OG_IMAGE_URL as string | undefined)?.trim();
const logoUrlEnv = (import.meta.env.VITE_ORGANIZATION_LOGO_URL as string | undefined)?.trim();
const sameAsRaw = (import.meta.env.VITE_ORG_SAME_AS as string | undefined)?.trim();
const sameAsList = sameAsRaw
  ? sameAsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  : [];
const contactEmailEnv = (import.meta.env.VITE_ORG_CONTACT_EMAIL as string | undefined)?.trim();

const resolvedOgImage = resolveOgImageUrl(siteOrigin, ogImageEnv);

usePageSeo({
  title: HOME_PAGE_SEO_TITLE,
  description: HOME_PAGE_SEO_DESCRIPTION,
  canonicalUrl,
  ogImageUrl: resolvedOgImage,
  jsonLd: buildHomeJsonLdGraph(siteOrigin, {
    ogImageUrl: resolvedOgImage,
    logoUrl: logoUrlEnv,
    sameAs: sameAsList.length ? sameAsList : undefined,
    contactEmail: contactEmailEnv,
  }),
});

const auth = useAuthStore();
const { games, loading, error } = useGamesCatalog();
const gameDirectories = computed(() => games.value.filter(game => game.is_active).map(game => {
  const gameOrigin = getGameSiteUrl(game.slug, siteOrigin);
  return {
    id: game.id,
    heading: getGuildDirectoryCopy(game).heading,
    href: gameOrigin === siteOrigin ? `/guilds?game_id=${game.id}` : `${gameOrigin}/guilds`,
  };
}));

function trackRegistration(button: LandingCtaButton) {
  if (!auth.isAuthenticated) {
    void recordLandingCtaClick(button).catch(() => {});
  }
}
</script>

<template>
  <div id="main-content" class="landing">
    <div class="landing-wrap">
      <LandingCamp
        :authenticated="auth.isAuthenticated"
        @recruit="trackRegistration('start_free')"
      />

      <nav class="games-bar" aria-label="Гильдии по играм">
        <span class="games-label">
          <Gamepad2 aria-hidden="true" />
          Гильдии по играм
        </span>
        <ul v-if="gameDirectories.length" class="game-links">
          <li v-for="directory in gameDirectories" :key="directory.id">
            <a :href="directory.href">
              {{ directory.heading }}
              <ArrowUpRight aria-hidden="true" />
            </a>
          </li>
        </ul>
        <span v-else-if="loading" role="status" class="text-sm text-muted-foreground">Загрузка игр…</span>
        <span v-else-if="!error" class="text-sm text-muted-foreground">Пока нет доступных игр.</span>
        <RouterLink to="/games" class="all-games">
          Все игры
          <ArrowRight aria-hidden="true" />
        </RouterLink>
      </nav>

      <LandingAudiences />
      <LandingShadowCharacters />
      <LandingGettingStarted
        :authenticated="auth.isAuthenticated"
        @register="trackRegistration('create_account')"
      />
      <LandingFaq />
    </div>
  </div>
</template>

<style scoped>
.landing {
  --landing-accent: #8a6329;
  --landing-subtle: #f3eee4;
  background: var(--background);
  color: var(--foreground);
}

.dark .landing {
  --landing-accent: #e5c080;
  --landing-subtle: #28251f;
}

.landing-wrap {
  width: min(100% - clamp(1.5rem, 6vw, 6rem), 80rem);
  margin-inline: auto;
  padding-block: clamp(.75rem, 2vw, 1.75rem) clamp(3rem, 5vw, 5rem);
}

.games-bar,
.game-links,
.games-label,
.game-links a,
.all-games {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.games-bar {
  min-height: 4.7rem;
  gap: .4rem 1.75rem;
  padding: .7rem clamp(.35rem, 2.4vw, 2rem);
  border-bottom: 1px solid var(--border);
}

.games-label,
.all-games {
  gap: .55rem;
  color: var(--muted-foreground);
  font-size: .875rem;
}

.games-label svg {
  width: 1.2rem;
}

.game-links {
  gap: .25rem 1.4rem;
}

.game-links a,
.all-games {
  min-height: 2.5rem;
  gap: .35rem;
  font-size: .875rem;
  font-weight: 600;
}

.game-links a:hover,
.all-games:hover {
  text-decoration: underline;
  text-underline-offset: .2em;
}

.game-links svg,
.all-games svg {
  width: .95rem;
  height: .95rem;
}

.all-games {
  margin-left: auto;
}

@media (max-width: 47.99rem) {
  .games-bar {
    column-gap: 1rem;
  }

  .game-links {
    order: 1;
    width: 100%;
  }
}
</style>
