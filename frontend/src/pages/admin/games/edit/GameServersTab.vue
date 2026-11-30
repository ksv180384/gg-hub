<script setup lang="ts">
import { gamesApi, type Game } from '@/shared/api/gamesApi';
import { Card } from '@/shared/ui';
import LocalizationServerSection from './LocalizationServerSection.vue';
import LocalizationServers from './LocalizationServers.vue';

const props = defineProps<{ game: Game }>();
const emit = defineEmits<{ 'update:game': [game: Game] }>();

async function refreshGame() {
  const updated = await gamesApi.getGame(props.game.id);
  emit('update:game', updated);
}
</script>

<template>
  <section class="space-y-4" aria-labelledby="servers-heading">
    <div>
      <h2 id="servers-heading" class="text-xl font-semibold tracking-tight">Серверы</h2>
      <p class="mt-1 text-sm text-muted-foreground">
        Добавляйте и объединяйте серверы в пределах одной локализации.
      </p>
    </div>
    <LocalizationServerSection
      v-for="(localization, index) in game.localizations"
      :key="localization.id"
      :localization="localization"
      :previous="game.localizations?.[index - 1]"
      :next="game.localizations?.[index + 1]"
    >
      <LocalizationServers
        :localization="localization"
        :game-id="game.id"
        :refresh-game="refreshGame"
      />
    </LocalizationServerSection>
    <Card v-if="!game.localizations?.length" class="space-y-3 p-5 shadow-none">
      <p class="text-sm">Для добавления серверов нужна локализация.</p>
      <RouterLink
        :to="{ query: { section: 'localizations' } }"
        class="text-sm font-medium underline underline-offset-4"
      >
        Перейти к локализациям
      </RouterLink>
    </Card>
  </section>
</template>
