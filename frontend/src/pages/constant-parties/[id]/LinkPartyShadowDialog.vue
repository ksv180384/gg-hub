<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Character } from '@/shared/api/charactersApi';
import type { ConstantParty } from '@/shared/api/constantPartiesApi';
import { partyShadowApi } from '@/shared/api/partyShadowApi';
import { Button, Input, Label } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import type { RosterCharacter } from './rosterCharacter';

const props = defineProps<{ party: ConstantParty; shadow: RosterCharacter }>();
const emit = defineEmits<{ close: [] }>();
const query = ref(props.shadow.name);
const candidates = ref<Character[]>([]);
const selected = ref<Character | null>(null);
const existing = computed(() => props.party.members?.find(member => member.character_id === selected.value?.id));
const link = ref('');
const message = ref('');
const error = ref('');
const busy = ref(false);
const searching = ref(false);

watch(query, (value, _, onCleanup) => {
  candidates.value = [];
  selected.value = null;
  if (!value.trim()) {
    searching.value = false;
    return;
  }
  let active = true;
  searching.value = true;
  const timer = setTimeout(async () => {
    try {
      const result = await partyShadowApi.search(props.party.id, value.trim());
      if (active) candidates.value = result;
    } catch (e) {
      if (active) error.value = e instanceof Error ? e.message : 'Не удалось выполнить поиск.';
    } finally {
      if (active) searching.value = false;
    }
  }, 250);
  onCleanup(() => {
    active = false;
    clearTimeout(timer);
  });
}, { immediate: true });

async function issue(target?: Character) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const result = await partyShadowApi.issue(props.party.id, props.shadow.characterId, target?.id, target ? existing.value?.id : undefined);
    link.value = result.path ? new URL(result.path, window.location.origin).href : '';
    message.value = target
      ? `Запрос отправлен владельцу персонажа «${target.name}».`
      : `Передайте ссылку игроку до ${new Date(result.expires_at).toLocaleString('ru-RU')}.`;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось выдать ссылку.';
  } finally {
    busy.value = false;
  }
}

async function revoke() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await partyShadowApi.revoke(props.party.id, props.shadow.characterId);
    link.value = '';
    message.value = 'Запрос и ссылка отозваны.';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось отозвать ссылку.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TitledModal open title="Привязать к игроку" :subtitle="shadow.name + ' · ' + party.name" :busy="busy" @close="emit('close')">
    <div class="grid gap-4">
      <div class="grid gap-2">
        <Label for="party-claim-search">Ник реального персонажа</Label>
        <Input id="party-claim-search" v-model="query" type="search" maxlength="255" />
        <p v-if="searching" role="status">Поиск…</p>
        <p v-else-if="query && !candidates.length" class="text-sm">Персонажи не найдены.</p>
        <Button
          v-for="candidate in candidates"
          :key="candidate.id"
          variant="outline"
          :aria-pressed="candidate.id === selected?.id"
          :disabled="busy"
          @click="selected = candidate"
        >
          {{ candidate.name }}
        </Button>
        <template v-if="selected">
          <p>Карточка «{{ shadow.name }}» будет связана с «{{ selected.name }}» после подтверждения владельцем.</p>
          <p v-if="existing">«{{ selected.name }}» уже в составе. Обе истории объединятся с сохранением роли этого персонажа.</p>
          <Button :disabled="busy" @click="issue(selected)">Отправить запрос владельцу</Button>
        </template>
      </div>
      <div class="grid gap-2 border-t pt-4">
        <Button variant="outline" :disabled="busy" @click="issue()">Создать ссылку для игрока</Button>
        <p v-if="message" role="status" class="text-sm">{{ message }}</p>
        <template v-if="link">
          <Label for="party-claim-url">Одноразовая ссылка</Label>
          <Input id="party-claim-url" :model-value="link" readonly @focus="($event.target as HTMLInputElement).select()" />
        </template>
        <Button variant="ghost" :disabled="busy" @click="revoke">Отозвать запрос или ссылку</Button>
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </div>
  </TitledModal>
</template>
