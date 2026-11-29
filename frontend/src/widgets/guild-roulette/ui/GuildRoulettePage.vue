<script setup lang="ts">
import { computed, reactive } from 'vue';
import { useRoute } from 'vue-router';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import NotFoundPage from '@/pages/not-found/index.vue';
import { useGuildRoulette } from '@/features/guild-roulette';
import RouletteWheelCard from './RouletteWheelCard.vue';
import RouletteParticipantsCard from './RouletteParticipantsCard.vue';

const route = useRoute();
const guildId = computed(() => Number(route.params.id));

/**
 * `reactive()` даёт ref-unwrapping для свойств объекта,
 * чтобы вниз не прокидывались `Ref<...>` и template читал значения напрямую.
 */
const model = reactive(useGuildRoulette(guildId));
</script>

<template>
  <NotFoundPage v-if="model.guildRouletteAccessNotFound" />
  <JournalFeed v-else aria-labelledby="roulette-title">
    <header class="min-w-0">
      <h1 id="roulette-title" class="text-2xl font-semibold tracking-tight md:text-3xl">Рулетка гильдии</h1>
      <GuildIdentityLink v-if="model.guild" :guild="model.guild" />
    </header>
    <div class="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(17rem,1fr)]">
      <RouletteWheelCard :model="model" />
      <RouletteParticipantsCard :model="model" />
    </div>
  </JournalFeed>
</template>
