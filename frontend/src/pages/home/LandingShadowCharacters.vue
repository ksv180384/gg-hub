<script setup lang="ts">
import { ref } from 'vue';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'radix-vue';
import { Check, Link2, Shield, UsersRound } from '@lucide/vue';
import { HOME_SHADOW_CLAIM, HOME_SHADOW_LEAD, HOME_SHADOW_TITLE } from '@/seo/homePageSeo';

const stages = [
  { value: 'before', label: 'До привязки', status: 'Без аккаунта', icon: UsersRound },
  { value: 'after', label: 'После привязки', status: 'Аккаунт привязан', icon: Check },
] as const;
const selected = ref('before');
</script>

<template>
  <section class="shadow-section" aria-labelledby="shadow-title">
    <div class="shadow-copy">
      <h2 id="shadow-title">{{ HOME_SHADOW_TITLE }}</h2>
      <p>{{ HOME_SHADOW_LEAD }}</p>
      <p>{{ HOME_SHADOW_CLAIM }}</p>
    </div>

    <TabsRoot v-model="selected" class="example">
      <div class="example-bar">
        <span class="example-title">
          <Shield aria-hidden="true" />
          Пример карточки
        </span>
        <TabsList aria-label="Привязка теневого персонажа" class="stage-list">
          <TabsTrigger v-for="stage in stages" :key="stage.value" :value="stage.value" class="stage">
            {{ stage.label }}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent v-for="stage in stages" :key="stage.value" :value="stage.value" class="example-body">
        <div class="identity">
          <div class="crest" aria-hidden="true">А</div>
          <div>
            <h3>Астра</h3>
            <p class="status" :class="{ linked: stage.value === 'after' }">
              <component :is="stage.icon" aria-hidden="true" />
              {{ stage.status }}
            </p>
          </div>
        </div>
        <dl class="stats">
          <div>
            <dt>Баланс ДКП</dt>
            <dd>120</dd>
          </div>
          <div>
            <dt>Посещения</dt>
            <dd>6</dd>
          </div>
          <div>
            <dt>Выдачи</dt>
            <dd>2</dd>
          </div>
        </dl>
        <p class="stage-caption">
          <Link2 aria-hidden="true" />
          {{ stage.value === 'before'
            ? 'Можно отмечать посещения, начислять ДКП и выдавать предметы.'
            : 'Игрок видит этот же баланс и историю в своей карточке.' }}
        </p>
      </TabsContent>
    </TabsRoot>
  </section>
</template>

<style scoped>
.shadow-section {
  display: grid;
  grid-template-columns: minmax(0, .95fr) minmax(0, 1.05fr);
  align-items: center;
  gap: clamp(2rem, 6vw, 6rem);
  padding: clamp(3rem, 6vw, 5.25rem) clamp(.15rem, 2vw, 2rem);
  border-bottom: 1px solid var(--border);
}

.shadow-copy h2 {
  margin-bottom: 1.1rem;
  font-size: clamp(2rem, 3.6vw, 3.4rem);
  font-weight: 650;
  letter-spacing: -.055em;
  line-height: 1.08;
}

.shadow-copy p {
  max-width: 52ch;
  font-size: clamp(.98rem, 1.3vw, 1.1rem);
  line-height: 1.65;
}

.shadow-copy p + p {
  margin-top: .9rem;
  color: var(--muted-foreground);
}

.example {
  overflow: hidden;
  border: 1px solid #374847;
  border-radius: 1.25rem;
  background: radial-gradient(ellipse at 95% 30%, #29413c 0, transparent 70%), #152324;
  color: #f6f4ec;
}

.example-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .65rem;
  padding: 1rem clamp(1rem, 2.4vw, 2rem);
  border-bottom: 1px solid #ffffff1f;
}

.example-title,
.status,
.stage-caption {
  display: flex;
  align-items: center;
  gap: .5rem;
}

.example-title {
  font-size: .83rem;
  font-weight: 600;
  color: #dce6de;
}

.example-title svg,
.status svg,
.stage-caption svg {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}

.stage-list {
  display: inline-flex;
  gap: .2rem;
  padding: .2rem;
  border: 1px solid #ffffff21;
  border-radius: .6rem;
  background: #0e191aca;
}

.stage {
  min-height: 2.1rem;
  padding-inline: .65rem;
  border-radius: .42rem;
  color: #c2d1cb;
  font-size: .78rem;
  font-weight: 600;
  cursor: pointer;
}

.stage[data-state='active'] {
  background: #dce5d9;
  color: #192521;
}

.stage:focus-visible {
  outline: 2px solid #eaca94;
  outline-offset: 2px;
}

.example-body {
  padding: clamp(1.2rem, 2.5vw, 2rem);
}

.identity {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.crest {
  display: grid;
  width: 3.75rem;
  height: 3.75rem;
  place-items: center;
  border: 1px solid #d8c49866;
  border-radius: 1rem;
  background: linear-gradient(135deg, #565441, #2e3a36);
  color: #f2d9a6;
  font: italic 2.4rem/1 Georgia, serif;
}

.identity h3 {
  font-size: 1.55rem;
  font-weight: 600;
  line-height: 1.2;
}

.status {
  margin-top: .3rem;
  color: #d5c6a8;
  font-size: .82rem;
}

.status.linked {
  color: #b9e4cb;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 1.5rem;
  padding-block: 1rem;
  border-block: 1px solid #ffffff20;
}

.stats div + div {
  padding-left: clamp(.65rem, 2vw, 1.75rem);
  border-left: 1px solid #ffffff25;
}

.stats dt,
.stage-caption {
  color: #c0cfc7;
  font-size: .8rem;
}

.stats dd {
  margin-top: .35rem;
  font-size: 1.55rem;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.stage-caption {
  min-height: 3em;
  margin-top: .85rem;
}

@media (max-width: 54rem) {
  .shadow-section {
    grid-template-columns: minmax(0, 1fr);
    gap: 1.5rem;
  }

  .shadow-copy p {
    max-width: 65ch;
  }
}
</style>
