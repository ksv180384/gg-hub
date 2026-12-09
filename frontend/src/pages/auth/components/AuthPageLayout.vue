<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { useTemplateRef } from 'vue';
import { RouterLink } from 'vue-router';
import { Card } from '@/shared/ui';
import CampfireLayer from '@/shared/ui/campfire/CampfireLayer.vue';
import { HOME_HERO_MOBILE_IMAGE_PATH } from '@/seo/homePageSeo';

defineProps<{
  title: string;
  subtitle: string;
  animateCampfire?: boolean;
}>();

const artwork = useTemplateRef<HTMLImageElement>('artwork');
</script>

<template>
  <div class="auth-page reading-theme">
    <RouterLink to="/" class="auth-back">
      <ArrowLeft aria-hidden="true" />
      На главную
    </RouterLink>

    <Card class="auth-card">
      <div class="auth-intro" :class="{ 'auth-intro-animated': animateCampfire }">
        <div class="auth-art" aria-hidden="true">
          <div class="auth-scene">
            <img
              ref="artwork"
              class="auth-painting"
              :src="HOME_HERO_MOBILE_IMAGE_PATH"
              alt=""
              width="720"
              height="540"
            >
            <CampfireLayer v-if="animateCampfire" :artwork="artwork" />
          </div>
        </div>
        <div class="auth-copy">
          <h1 id="auth-title">{{ title }}</h1>
          <p>{{ subtitle }}</p>
        </div>
      </div>
      <div class="auth-content">
        <slot />
      </div>
    </Card>
  </div>
</template>

<style scoped>
.auth-page {
  width: min(100% - clamp(1.5rem, 6vw, 6rem), 62rem);
  margin-inline: auto;
  padding-block: clamp(0.75rem, 2vw, 1.75rem) clamp(2rem, 5vw, 4rem);
}

.auth-back {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  color: var(--muted-foreground);
  font-size: 0.875rem;
}

.auth-back svg {
  width: 1rem;
}

.auth-back:hover {
  color: var(--foreground);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.auth-card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  overflow: hidden;
  border-radius: clamp(1rem, 2vw, 1.75rem);
  box-shadow: none;
}

.auth-intro {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: end;
  min-height: 19rem;
  background: #101f27;
  color: #fff6e1;
}

.auth-art {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  container-type: size;
}

/* Crop the painting, ember bed and canvas together in the painting's 4:3 coordinates. */
.auth-scene {
  position: absolute;
  left: 50%;
  top: var(--camp-focus, 50%);
  width: max(100%, calc(100cqh * 4 / 3));
  aspect-ratio: 4 / 3;
  transform: translate(-50%, calc(-1 * var(--camp-focus, 50%)));
}

.auth-painting {
  display: block;
  width: 100%;
  height: auto;
}

.auth-copy {
  padding: clamp(1.25rem, 3vw, 2.5rem);
  padding-top: 4rem;
  background: linear-gradient(transparent, #0b161de8 52%, #0b161d);
  overflow-wrap: anywhere;
}

.auth-copy h1 {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1.8rem, 3.5vw, 3rem);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1.08;
  text-wrap: balance;
}

.auth-copy p {
  margin-top: 0.6rem;
  color: #f2e9d9;
  line-height: 1.5;
}

.auth-content {
  align-self: center;
  min-width: 0;
  padding: clamp(1.25rem, 3vw, 2.5rem);
}

@media (max-width: 47.99rem) {
  .auth-page {
    max-width: 32rem;
  }

  .auth-card {
    grid-template-columns: minmax(0, 1fr);
  }

  .auth-intro {
    --camp-focus: 55%;
    min-height: 9rem;
  }

  .auth-intro-animated {
    --camp-focus: 54%;
    grid-template-rows: clamp(6.5rem, 27vw, 8rem) auto;
  }

  .auth-intro-animated .auth-art {
    position: relative;
    align-self: stretch;
  }

  .auth-intro-animated .auth-copy {
    margin-top: -1.25rem;
    padding-top: 1.65rem;
    background: linear-gradient(transparent, #0b161d 1.5rem);
  }
}
</style>
