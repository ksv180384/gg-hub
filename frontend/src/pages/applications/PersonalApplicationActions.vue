<script setup lang="ts">
import { ref } from 'vue';
import { Check, Undo2, X } from '@lucide/vue';
import { guildsApi, type GuildApplicationItem } from '@/shared/api/guildsApi';
import { Button, Spinner } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import { useSiteContextStore } from '@/stores/siteContext';

type Decision = 'accept' | 'transfer' | 'decline' | 'withdraw';

const props = defineProps<{ application: GuildApplicationItem }>();
const emit = defineEmits<{ decided: [result: GuildApplicationItem] }>();
const site = useSiteContextStore();
const busy = ref<Decision | null>(null);
const confirming = ref(false);
const error = ref('');

function askToWithdraw() {
  error.value = '';
  confirming.value = true;
}

async function decide(action: Decision) {
  const entry = props.application;
  if (busy.value || entry.status !== (action === 'withdraw' ? 'pending' : 'invitation')) return;
  busy.value = action;
  error.value = '';
  try {
    let updated: GuildApplicationItem;
    if (action === 'withdraw') {
      updated = await guildsApi.withdrawGuildApplication(entry.guild_id, entry.id);
    } else if (action === 'decline') {
      updated = await guildsApi.declineGuildInvitation(entry.guild_id, entry.id);
    } else {
      updated = await guildsApi.acceptGuildInvitation(entry.guild_id, entry.id, {
        shadow_character_id: action === 'transfer' ? entry.shadow_character_id : null,
      });
      site.triggerGuildsRefresh();
    }
    site.triggerApplicationsRefresh();
    confirming.value = false;
    emit('decided', updated);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сохранить решение.';
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div class="grid gap-3 border-t px-5 py-4 sm:px-7">
    <div v-if="application.status === 'invitation'" class="grid gap-2 sm:flex sm:flex-wrap">
      <Button
        v-if="application.shadow_character_id"
        class="h-auto min-h-11 whitespace-normal text-left"
        :disabled="!!busy"
        @click="decide('transfer')"
      >
        <Spinner v-if="busy === 'transfer'" class="size-4" />
        <Check v-else aria-hidden="true" />
        Принять и перенести историю карточки №{{ application.shadow_character_id }}
      </Button>
      <Button
        class="min-h-11"
        :variant="application.shadow_character_id ? 'outline' : 'default'"
        :disabled="!!busy"
        @click="decide('accept')"
      >
        <Spinner v-if="busy === 'accept'" class="size-4" />
        <Check v-else-if="!application.shadow_character_id" aria-hidden="true" />
        {{ application.shadow_character_id ? 'Принять без переноса' : 'Принять приглашение' }}
      </Button>
      <Button variant="outline" class="min-h-11" :disabled="!!busy" @click="decide('decline')">
        <Spinner v-if="busy === 'decline'" class="size-4" />
        <X v-else aria-hidden="true" />
        Отклонить
      </Button>
    </div>
    <Button v-else class="min-h-11 justify-self-start" variant="outline" @click="askToWithdraw">
      <Undo2 aria-hidden="true" />
      Отозвать заявку
    </Button>
    <p v-if="error && !confirming" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <ConfirmDialog
      v-model:open="confirming"
      class="reading-theme"
      title="Отозвать заявку?"
      confirm-label="Отозвать"
      :loading="busy === 'withdraw'"
      @confirm="decide('withdraw')"
    >
      <template #description>
        Заявка в гильдию «{{ application.guild?.name || `#${application.guild_id}` }}» будет снята с рассмотрения.
        <span v-if="error" role="alert" class="mt-2 block text-destructive">{{ error }}</span>
      </template>
    </ConfirmDialog>
  </div>
</template>
