<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import { Button, Input, Label } from '@/shared/ui';
import type { Character } from '@/shared/api/charactersApi';

defineProps<{
  open: boolean;
  query: string;
  message: string;
  candidates: Character[];
  searching: boolean;
  invitingCharacterId: number | null;
  serverName?: string;
  error: string | null;
}>();

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void;
  (event: 'update:query', value: string): void;
  (event: 'update:message', value: string): void;
  (event: 'invite', character: Character): void;
}>();
</script>

<template>
  <TitledModal
    :open="open"
    title="Пригласить персонажа"
    :subtitle="serverName"
    :busy="invitingCharacterId !== null"
    @close="emit('update:open', false)"
  >
    <div class="grid min-w-0 gap-4">
      <HistoryRetentionNote kind="partyInvitations" />
      <div class="grid gap-2">
        <Label for="party-invite-query">Ник персонажа</Label>
        <Input
          id="party-invite-query"
          type="search"
          :model-value="query"
          placeholder="Поиск по нику"
          @update:model-value="emit('update:query', $event)"
        />
      </div>
      <div class="grid gap-2">
        <Label for="party-invite-message">Сообщение <span class="text-muted-foreground">(необязательно)</span></Label>
        <textarea
          id="party-invite-message"
          :value="message"
          rows="2"
          class="w-full resize-y rounded-lg border bg-muted/25 px-3 py-2 text-sm focus-visible:outline-ring"
          @input="emit('update:message', ($event.target as HTMLTextAreaElement).value)"
        />
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="searching || query.trim().length < 2 || !candidates.length" role="status" class="border-t pt-4 text-sm text-muted-foreground">
        {{ searching ? 'Поиск…' : query.trim().length < 2 ? 'Введите минимум два символа.' : 'Персонажи не найдены.' }}
      </p>
      <ul v-else class="max-h-64 divide-y overflow-y-auto rounded-xl border">
        <li v-for="candidate in candidates" :key="candidate.id" class="flex items-center justify-between gap-2 p-3">
          <div class="min-w-0">
            <p class="text-sm font-semibold wrap-anywhere">{{ candidate.name }}</p>
            <p class="text-xs text-muted-foreground">{{ candidate.server?.name || serverName }}</p>
          </div>
          <Button size="sm" :disabled="invitingCharacterId !== null" @click="emit('invite', candidate)">
            Пригласить
          </Button>
        </li>
      </ul>
    </div>
  </TitledModal>
</template>
