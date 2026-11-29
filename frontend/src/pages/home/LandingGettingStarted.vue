<script setup lang="ts">
import { ArrowRight } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import { HOME_START_HEADING, HOME_START_STEPS } from '@/seo/homePageSeo';

defineProps<{ authenticated: boolean }>();
const emit = defineEmits<{ register: [] }>();

function handleStepClick(href: string) {
  if (href === '/register') {
    emit('register');
  }
}
</script>

<template>
  <section class="start" aria-labelledby="start-title">
    <h2 id="start-title">{{ HOME_START_HEADING }}</h2>
    <ol class="steps">
      <li v-for="(step, index) in HOME_START_STEPS" :key="step.href" class="step">
        <span class="step-number" aria-hidden="true">{{ index + 1 }}</span>
        <div>
          <h3>
            <span v-if="step.href === '/register' && authenticated">Аккаунт создан</span>
            <RouterLink v-else :to="step.href" class="step-link" @click="handleStepClick(step.href)">
              {{ step.title }}
              <ArrowRight aria-hidden="true" />
            </RouterLink>
          </h3>
          <p>{{ step.text }}</p>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.start {
  padding-block: clamp(1.75rem, 3.5vw, 3rem);
}

.start h2 {
  margin-bottom: clamp(1rem, 2vw, 1.65rem);
  font-size: clamp(1.8rem, 3vw, 2.7rem);
  font-weight: 650;
  letter-spacing: -.045em;
  line-height: 1.12;
}

.steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(1rem, 3vw, 3rem);
}

.step {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: .75rem;
}

.step-number {
  display: grid;
  width: 1.85rem;
  height: 1.85rem;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--landing-accent) 32%, var(--border));
  border-radius: 50%;
  background: var(--landing-subtle);
  color: var(--landing-accent);
  font-size: .875rem;
  font-weight: 650;
}

.step h3 {
  font-size: 1.1rem;
  font-weight: 650;
  line-height: 1.85rem;
}

.step p {
  margin: .25rem 0;
  color: var(--muted-foreground);
  font-size: .95rem;
  line-height: 1.5;
}

.step-link {
  display: inline-flex;
  align-items: center;
  gap: .4rem;
  color: var(--foreground);
}

.step-link:hover,
.step-link:focus-visible {
  color: var(--landing-accent);
  text-decoration: underline;
  text-underline-offset: .2em;
}

.step-link svg {
  width: 1rem;
  flex-shrink: 0;
  color: var(--landing-accent);
}

@media (max-width: 48rem) {
  .steps {
    grid-template-columns: minmax(0, 1fr);
    gap: .7rem;
  }

  .step + .step {
    border-top: 1px solid var(--border);
    padding-top: .75rem;
  }
}
</style>
