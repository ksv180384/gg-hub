<script setup lang="ts">
import { ArrowUpRight, Flag, Map } from '@lucide/vue';
import { useTemplateRef } from 'vue';
import { RouterLink } from 'vue-router';
import Button from '@/shared/ui/button/Button.vue';
import {
  HOME_CREATE_GUILD_LABEL,
  HOME_HERO_IMAGE_PATH,
  HOME_HERO_MOBILE_IMAGE_PATH,
  HOME_PAGE_HEADING,
  HOME_PAGE_LEAD,
} from '@/seo/homePageSeo';
import CampfireLayer from '@/shared/ui/campfire/CampfireLayer.vue';

defineProps<{
  authenticated: boolean;
}>();

const emit = defineEmits<{
  recruit: [];
}>();

const artwork = useTemplateRef<HTMLImageElement>('artwork');
const illustrations = {
  '--camp-wide': `url("${HOME_HERO_IMAGE_PATH}")`,
  '--camp-close': `url("${HOME_HERO_MOBILE_IMAGE_PATH}")`,
};
</script>

<template>
  <section class="camp" aria-label="Главный экран">
    <div class="camp-copy">
      <h1>{{ HOME_PAGE_HEADING }}</h1>
      <p>{{ HOME_PAGE_LEAD }}</p>
    </div>

    <div class="camp-scene" :style="illustrations">
      <picture>
        <source
          media="(max-width: 767px)"
          :srcset="HOME_HERO_MOBILE_IMAGE_PATH"
          width="720"
          height="540"
        >
        <img
          ref="artwork"
          :src="HOME_HERO_IMAGE_PATH"
          width="1728"
          height="720"
          alt="Вечерний лагерь гильдии. Слева офицер склонился над картой, справа от костра стоит знаменосец."
          fetchpriority="high"
        >
      </picture>
      <CampfireLayer :artwork="artwork" />
      <div class="camp-stop camp-map">
        <Button as-child variant="outline" class="camp-link">
          <RouterLink to="/guilds">
            <Map aria-hidden="true" />
            Найти гильдию
            <ArrowUpRight class="camp-arrow" aria-hidden="true" />
          </RouterLink>
        </Button>
      </div>
      <div class="camp-stop camp-standard">
        <Button as-child class="camp-link">
          <RouterLink
            :to="authenticated ? '/guilds/create' : '/register'"
            @click="emit('recruit')"
          >
            <Flag aria-hidden="true" />
            {{ HOME_CREATE_GUILD_LABEL }}
            <ArrowUpRight class="camp-arrow" aria-hidden="true" />
          </RouterLink>
        </Button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.camp {
  display: grid;
  isolation: isolate;
  overflow: hidden;
  border-radius: clamp(1rem, 2vw, 1.75rem);
  background: #101f27;
  color: #fff6e1;
}

.camp-copy {
  position: relative;
  z-index: 1;
  padding: clamp(1.25rem, 3vw, 2.6rem);
}

.camp h1 {
  max-width: 23ch;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(2rem, 3.5vw, 3.2rem);
  font-weight: 500;
  letter-spacing: -.035em;
  line-height: 1.06;
  text-wrap: balance;
}

.camp-copy p {
  max-width: 57ch;
  margin-top: .8rem;
  color: #f2e9d9;
  font-size: clamp(.94rem, 1.22vw, 1.06rem);
  line-height: 1.5;
}

.camp-scene {
  --camp-image: var(--camp-wide);
  --map-shape: polygon(11% 66%, 31% 63%, 36% 71%, 16% 80%, 13% 78%);
  --flag-shape: polygon(79.8% 4%, 91% 9%, 95% 15%, 99% 16%, 100% 42%, 94% 39%, 90% 31%, 86% 32%, 82% 27%, 79% 28%);
  position: relative;
  isolation: isolate;
  aspect-ratio: 12 / 5;
}

.camp-scene img {
  display: block;
  width: 100%;
  height: auto;
}

.camp-scene::before,
.camp-scene::after {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.camp-stop {
  position: absolute;
  z-index: 1;
  bottom: 7%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
}

.camp-map {
  inset-inline: 9% 62%;
  top: 60%;
}

.camp-standard {
  inset-inline: 73% 2%;
  top: 4%;
}

.camp-link {
  min-height: 2.85rem;
  max-width: 100%;
  gap: .55rem;
  padding-inline: 1rem;
  border: 1px solid #d5b47c;
  border-radius: .55rem;
  background: #1c2829;
  color: #fff0cf;
  box-shadow: 0 3px 14px #090e12a6;
  pointer-events: auto;
}

/* The painted object and its caption share one native link and one tab stop. */
.camp-link::before {
  position: absolute;
  inset: 0;
  content: '';
}

.camp-standard .camp-link {
  background: #efd29d;
  color: #291f13;
}

.camp-link:is(:hover, :focus-visible) {
  border-color: #fff0cb;
  background: #344041;
  color: #fff6e3;
}

.camp-standard .camp-link:is(:hover, :focus-visible) {
  background: #ffe4af;
  color: #291f13;
}

.camp-link:focus-visible {
  outline: 3px solid white;
  outline-offset: 3px;
}

@media (min-width: 68rem) {
  .camp-copy,
  .camp-scene {
    grid-area: 1 / 1;
  }

  .camp-copy {
    align-self: start;
    justify-self: start;
    width: 58%;
    background: radial-gradient(ellipse at top left, #0b161de6 10%, #0b161d99 54%, transparent 76%);
    text-shadow: 0 1px 5px #071116;
  }
}

@media (max-width: 767px) {
  .camp-scene {
    --camp-image: var(--camp-close);
    --map-shape: polygon(12% 58%, 28% 52%, 37% 59%, 33% 63%, 16% 68%);
    --flag-shape: polygon(76% 5%, 91% 8%, 100% 15%, 100% 37%, 94% 31%, 88% 29%, 83% 27%, 79% 25%, 74% 27%);
    aspect-ratio: 4 / 3;
  }

  .camp-copy {
    padding-bottom: 1rem;
  }

  .camp-copy::after {
    position: absolute;
    inset: 100% 0 auto;
    height: 1.5rem;
    background: linear-gradient(#101f27, transparent);
    content: '';
    pointer-events: none;
  }

  .camp-stop {
    bottom: 8%;
  }

  .camp-map {
    inset-inline: 2% 51%;
    top: 50%;
  }

  .camp-standard {
    inset-inline: 51% 2%;
  }
}

@media (max-width: 28rem) {
  .camp-link {
    gap: .35rem;
    padding-inline: .5rem;
    font-size: .82rem;
  }

  .camp-arrow {
    display: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .camp-scene:has(.camp-map a:is(:hover, :focus-visible))::before,
  .camp-scene:has(.camp-standard a:is(:hover, :focus-visible))::after {
    content: '';
    background: var(--camp-image) center / 100% 100% no-repeat;
  }

  .camp-scene:has(.camp-map a:is(:hover, :focus-visible))::before {
    clip-path: var(--map-shape);
    transform-origin: 28% 65%;
    animation: camp-unroll .85s ease-out both;
  }

  .camp-scene:has(.camp-standard a:is(:hover, :focus-visible))::after {
    clip-path: var(--flag-shape);
    transform-origin: 79% 12%;
    animation: camp-breeze 1.2s ease-in-out;
  }
}

@keyframes camp-unroll {
  from {
    transform: none;
  }
  to {
    filter: brightness(1.12);
    transform: scale(1.025, 1.06);
  }
}

@keyframes camp-breeze {
  30% {
    transform: skewY(1.4deg) scaleX(1.012);
  }
  70% {
    transform: skewY(-.8deg);
  }
}
</style>
