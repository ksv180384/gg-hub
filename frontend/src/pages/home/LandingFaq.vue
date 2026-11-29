<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { HOME_FAQ_ITEMS, HOME_FAQ_SECTION_HEADING } from '@/seo/homePageSeo';

const groups = [HOME_FAQ_ITEMS.slice(0, 4), HOME_FAQ_ITEMS.slice(4)];
</script>

<template>
  <section class="faq" aria-labelledby="faq-heading">
    <h2 id="faq-heading">{{ HOME_FAQ_SECTION_HEADING }}</h2>
    <div class="questions">
      <component
        :is="index === 0 ? 'div' : 'details'"
        v-for="(items, index) in groups"
        :key="index"
      >
        <summary v-if="index > 0" class="more-questions">
          Другие вопросы ({{ items.length }})
        </summary>
        <details v-for="item in items" :key="item.question" name="landing-question" class="question">
          <summary>
            {{ item.question }}
            <Plus aria-hidden="true" />
          </summary>
          <p>{{ item.answer }}</p>
        </details>
      </component>
    </div>
  </section>
</template>

<style scoped>
.faq {
  display: grid;
  grid-template-columns: minmax(0, .65fr) minmax(0, 1.35fr);
  align-items: start;
  gap: clamp(1.5rem, 5vw, 5rem);
  padding-block: clamp(2.5rem, 5vw, 4.75rem);
  border-top: 1px solid var(--border);
}

.faq h2 {
  font-size: clamp(1.8rem, 3vw, 2.7rem);
  font-weight: 650;
  letter-spacing: -.045em;
  line-height: 1.12;
}

.question {
  border-bottom: 1px solid var(--border);
}

.more-questions {
  width: fit-content;
  padding-block: 1rem;
  color: var(--landing-accent);
  font-size: .9rem;
  font-weight: 600;
  cursor: pointer;
}

.question summary {
  display: flex;
  gap: .9rem;
  align-items: center;
  justify-content: space-between;
  padding-block: 1rem;
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}

.question summary::-webkit-details-marker {
  display: none;
}

.question summary:hover,
.question[open] summary {
  color: var(--landing-accent);
}

.question svg {
  width: 1.1rem;
  height: 1.1rem;
  flex-shrink: 0;
}

.question[open] svg {
  transform: rotate(45deg);
}

.question p {
  max-width: 65ch;
  padding: 0 1.5rem 1.2rem 0;
  font-size: .95rem;
  line-height: 1.65;
  color: var(--muted-foreground);
}

@media (max-width: 48rem) {
  .faq {
    grid-template-columns: minmax(0, 1fr);
    gap: .8rem;
  }
}
</style>
