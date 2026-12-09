<script setup lang="ts">
import { ref, watch } from 'vue';
import { shadowRosterApi, type ClaimTarget } from '@/shared/api/shadowRosterApi';
import { Button, Input, Label } from '@/shared/ui';

const props = defineProps<{
  guildId: number;
  characterId: number;
  disabled: boolean;
}>();
const selected = defineModel<ClaimTarget | null>({ required: true });
const query = ref('');
const results = ref<ClaimTarget[]>([]);
const searching = ref(false);
const error = ref('');

watch(query, (value, _, onCleanup) => {
  selected.value = null;
  results.value = [];
  error.value = '';
  const name = value.trim();
  searching.value = Boolean(name);
  if (!name) return;

  let active = true;
  const timer = setTimeout(async () => {
    try {
      const characters = await shadowRosterApi.claimTargets(props.guildId, props.characterId, name);
      if (active) results.value = characters;
    } catch (e) {
      if (active) error.value = e instanceof Error ? e.message : 'Не удалось найти персонажей.';
    } finally {
      if (active) searching.value = false;
    }
  }, 250);
  onCleanup(() => {
    active = false;
    clearTimeout(timer);
  });
});
</script>

<template>
  <div class="grid gap-2">
    <Label for="guild-claim-search">Ник реального персонажа</Label>
    <Input
      id="guild-claim-search"
      v-model="query"
      type="search"
      maxlength="255"
      placeholder="Введите ник на этом сервере"
      :disabled="disabled"
    />
    <p v-if="searching" role="status" class="text-sm text-muted-foreground">Поиск…</p>
    <p v-else-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <p v-else-if="query.trim() && !results.length" role="status" class="text-sm text-muted-foreground">
      Подходящих персонажей не найдено.
    </p>
    <div v-if="results.length" class="flex max-h-48 flex-wrap gap-2 overflow-auto">
      <Button
        v-for="candidate in results"
        :key="candidate.id"
        type="button"
        :variant="candidate.id === selected?.id ? 'secondary' : 'outline'"
        :aria-pressed="candidate.id === selected?.id"
        :disabled="disabled"
        @click="selected = candidate"
      >
        {{ candidate.name }}
      </Button>
    </div>
  </div>
</template>
