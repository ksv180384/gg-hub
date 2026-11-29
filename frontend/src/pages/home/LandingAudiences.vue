<script setup lang="ts">
import { Compass, Shield } from '@lucide/vue';
import { HOME_AUDIENCES } from '@/seo/homePageSeo';
import Card from '@/shared/ui/card/Card.vue';

const icons = { players: Compass, guilds: Shield };
</script>

<template>
  <div class="audiences">
    <Card
      v-for="audience in HOME_AUDIENCES"
      :key="audience.key"
      class="audience"
      :class="audience.key"
      role="region"
      :aria-labelledby="`for-${audience.key}`"
    >
      <div class="audience-heading">
        <span class="audience-icon">
          <component :is="icons[audience.key]" aria-hidden="true" />
        </span>
        <h2 :id="`for-${audience.key}`">{{ audience.title }}</h2>
      </div>
      <ul>
        <li v-for="feature in audience.features" :key="feature.title">
          <strong>{{ feature.title }}.</strong> {{ feature.text }}
        </li>
      </ul>
    </Card>
  </div>
</template>

<style scoped>
.audiences {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(.75rem, 2vw, 1.5rem);
  padding-top: clamp(1.25rem, 3vw, 2.5rem);
}

.audience {
  --tint: var(--landing-accent);
  padding: clamp(1rem, 2.2vw, 2rem);
  border-color: color-mix(in srgb, var(--tint) 23%, var(--border));
  border-radius: 1.1rem;
  background: linear-gradient(125deg, color-mix(in srgb, var(--tint) 9%, var(--card)), var(--card) 83%);
  box-shadow: none;
}

.players {
  --tint: #397669;
}

.dark .players {
  --tint: #88c7b4;
}

.audience-heading {
  display: flex;
  align-items: center;
  gap: .75rem;
}

.audience-icon {
  display: grid;
  width: 2.65rem;
  height: 2.65rem;
  place-items: center;
  border-radius: .8rem;
  background: color-mix(in srgb, var(--tint) 12%, var(--card));
  color: var(--tint);
}

.audience-icon svg {
  width: 1.45rem;
  height: 1.45rem;
}

.audience h2 {
  font-size: clamp(1.45rem, 2.35vw, 2rem);
  font-weight: 650;
  line-height: 1.15;
  letter-spacing: -.04em;
}

.audience ul {
  display: grid;
  gap: .6rem;
  margin-top: 1rem;
  border-top: 1px solid color-mix(in srgb, var(--tint) 18%, var(--border));
  padding-top: .85rem;
}

.audience li {
  color: var(--muted-foreground);
  font-size: .95rem;
  line-height: 1.5;
}

.audience strong {
  font-weight: 650;
  color: var(--foreground);
}

@media (max-width: 42rem) {
  .audiences {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
