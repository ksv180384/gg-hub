<script setup lang="ts">
import { ref } from 'vue';
import { Check } from '@lucide/vue';
import { constantPartiesApi, type ConstantPartyInvitation } from '@/shared/api/constantPartiesApi';
import { Button, Spinner } from '@/shared/ui';

const props = defineProps<{ invitation: ConstantPartyInvitation }>();
const emit = defineEmits<{
  accepted: [partyId: number];
  declined: [];
}>();
const pending = ref<'accept' | 'decline' | null>(null);
const error = ref('');

async function respond(action: 'accept' | 'decline') {
  if (pending.value || props.invitation.status !== 'pending') return;
  pending.value = action;
  error.value = '';
  try {
    if (action === 'accept') {
      const result = await constantPartiesApi.acceptInvitation(props.invitation.id);
      emit('accepted', result.constant_party_id);
    } else {
      await constantPartiesApi.declineInvitation(props.invitation.id);
      emit('declined');
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось ответить на приглашение.';
  } finally {
    pending.value = null;
  }
}
</script>

<template>
  <li class="grid min-w-0 items-start gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-5 sm:p-5">
    <div class="grid min-w-0 gap-2">
      <h3 class="font-semibold wrap-anywhere">{{ invitation.constant_party?.name || 'Конст пати' }}</h3>
      <dl
        v-if="invitation.invited_character?.name || invitation.invited_by_character?.name"
        class="flex flex-wrap gap-x-4 gap-y-1 text-sm"
      >
        <div v-if="invitation.invited_character?.name" class="min-w-0">
          <dt class="inline text-muted-foreground">Для персонажа</dt>
          <dd class="ml-1 inline font-medium wrap-anywhere">{{ invitation.invited_character.name }}</dd>
        </div>
        <div v-if="invitation.invited_by_character?.name" class="min-w-0">
          <dt class="inline text-muted-foreground">Пригласил</dt>
          <dd class="ml-1 inline font-medium wrap-anywhere">{{ invitation.invited_by_character.name }}</dd>
        </div>
      </dl>
      <blockquote
        v-if="invitation.message"
        aria-label="Сообщение к приглашению"
        class="border-l-2 border-foreground/25 pl-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
      >{{ invitation.message }}</blockquote>
    </div>
    <div v-if="invitation.status === 'pending'" class="flex flex-wrap gap-2">
      <Button size="sm" class="min-h-9 rounded-lg" :disabled="!!pending" @click="respond('accept')">
        <Spinner v-if="pending === 'accept'" />
        <Check v-else aria-hidden="true" />
        Принять
      </Button>
      <Button variant="outline" size="sm" class="min-h-9 rounded-lg" :disabled="!!pending" @click="respond('decline')">
        <Spinner v-if="pending === 'decline'" />
        Отклонить
      </Button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive sm:col-span-2">{{ error }}</p>
  </li>
</template>
