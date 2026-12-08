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
import Button from '@/shared/ui/button/Button.vue';
import { useAuthStore } from '@/stores/auth';
import {
  buildHomeCanonicalUrl,
  buildHomeJsonLdGraph,
  HOME_CREATE_GUILD_LABEL,
  HOME_HERO_IMAGE_PATH,
  HOME_HERO_MOBILE_IMAGE_PATH,
  HOME_PAGE_HEADING,
  HOME_PAGE_LEAD,
  HOME_PAGE_SEO_DESCRIPTION,
  HOME_PAGE_SEO_TITLE,
  resolveOgImageUrl,
} from '@/seo/homePageSeo';
import LandingAudiences from './LandingAudiences.vue';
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
      <section class="hero" aria-label="Главный экран">
        <picture class="hero-art">
          <source media="(max-width: 767px)" :srcset="HOME_HERO_MOBILE_IMAGE_PATH">
          <img
            :src="HOME_HERO_IMAGE_PATH"
            alt=""
            width="1920"
            height="1080"
            fetchpriority="high"
          >
        </picture>
        <div class="hero-copy">
          <h1>{{ HOME_PAGE_HEADING }}</h1>
          <p>{{ HOME_PAGE_LEAD }}</p>
          <div class="hero-actions">
            <Button as-child class="hero-primary">
              <RouterLink
                :to="auth.isAuthenticated ? '/guilds/create' : '/register'"
                @click="trackRegistration('start_free')"
              >
                {{ HOME_CREATE_GUILD_LABEL }}
                <ArrowRight aria-hidden="true" />
              </RouterLink>
            </Button>
            <Button as-child variant="outline" class="hero-secondary">
              <RouterLink to="/guilds">Найти гильдию</RouterLink>
            </Button>
          </div>
        </div>
      </section>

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

.hero {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: center;
  min-height: clamp(27rem, 37vw, 33rem);
  overflow: hidden;
  border-radius: clamp(1rem, 2vw, 1.75rem);
  background: #111a1c;
  color: #faf8f3;
}

.hero-art,
.hero-art img,
.hero::after {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.hero-art img {
  object-fit: cover;
  object-position: center 49%;
}

.hero::after {
  content: '';
  background: linear-gradient(90deg, #0d171bec 2%, #0d171bd9 26%, #10191c80 52%, transparent 80%);
}

.hero-copy {
  position: relative;
  z-index: 1;
  padding: clamp(2rem, 4.6vw, 4.75rem);
}

.hero h1 {
  max-width: 18ch;
  font-size: clamp(2.85rem, 4.9vw, 4.5rem);
  font-weight: 650;
  letter-spacing: -.06em;
  line-height: 1.04;
  text-wrap: balance;
}

.hero-copy > p {
  max-width: 41ch;
  margin-block: 1.45rem 1.65rem;
  color: #e5e8e6;
  font-size: clamp(1rem, 1.3vw, 1.13rem);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: .65rem;
}

.hero-primary,
.hero-secondary {
  min-height: 2.85rem;
  padding-inline: 1.1rem;
  border-radius: .7rem;
}

.hero-primary {
  border-color: #f2d69d;
  background: #f2d69d;
  color: #242015;
}

.hero-primary:hover {
  background: #ffe4b4;
}

.hero-secondary {
  border-color: #d9ded461;
  background: #162025cf;
  color: white;
}

.hero-secondary:hover {
  background: #29363a;
  color: white;
}

.hero a:focus-visible {
  outline: 2px solid white;
  outline-offset: 3px;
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
  .hero {
    min-height: 32rem;
    align-items: end;
  }

  .hero-art img {
    object-position: center 35%;
  }

  .hero::after {
    background: linear-gradient(0deg, #0c1519 1%, #0c1519e8 29%, #0c15198c 57%, transparent 87%);
  }

  .hero-copy {
    padding: clamp(1.2rem, 5vw, 2rem);
  }

  .hero h1 {
    font-size: clamp(2.25rem, 8.5vw, 3.8rem);
  }

  .hero-copy > p {
    margin-block: 1rem 1.25rem;
    font-size: .98rem;
  }

  .games-bar {
    column-gap: 1rem;
  }

  .game-links {
    order: 1;
    width: 100%;
  }
}

@media (max-width: 26rem) {
  .hero-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
