<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { Check, X } from '@lucide/vue';
import type { RaidApplicationItem } from '@/shared/api/guildsApi';
import { Button } from '@/shared/ui';
import CharacterClassIcons from '@/entities/character/ui/CharacterClassIcons.vue';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import RosterMemberTags from '../roster/RosterMemberTags.vue';

defineProps<{
  open: boolean;
  raidName: string;
  applications: RaidApplicationItem[];
  loading: boolean;
  error: string;
  decidingId: number | null;
}>();
const emit = defineEmits<{
  close: [];
  retry: [];
  accept: [id: number];
  reject: [id: number];
}>();
</script>

<template>
  <TitledModal
    :open="open"
    title="Заявки на вступление"
    :subtitle="raidName"
    :busy="decidingId != null"
    @close="emit('close')"
  >
    <HistoryRetentionNote kind="raidApplications" class="mb-3" />
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Загрузка заявок…</p>
    <div v-if="error" class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button v-if="!applications.length" variant="outline" size="sm" @click="emit('retry')">Повторить</Button>
    </div>
    <p v-if="!loading && !error && !applications.length" role="status" class="py-2 text-sm text-muted-foreground">
      Новых заявок нет.
    </p>
    <ul v-if="applications.length" class="grid gap-3">
      <li v-for="application in applications" :key="application.id" class="grid gap-3 rounded-xl border p-4">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="font-semibold wrap-anywhere">{{ application.character?.name || 'Персонаж #' + application.character_id }}</h3>
          <CharacterClassIcons :classes="application.character?.game_classes" focusable />
        </div>
        <RosterMemberTags v-if="application.character" :member="application.character" show-all />
        <div class="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          <Button size="sm" variant="outline" :disabled="decidingId != null" @click="emit('reject', application.id)">
            <X aria-hidden="true" /> Отклонить
          </Button>
          <Button size="sm" :disabled="decidingId != null" @click="emit('accept', application.id)">
            <Check aria-hidden="true" /> Принять
          </Button>
        </div>
      </li>
    </ul>
  </TitledModal>
</template>
