<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Check, ShieldPlus } from '@lucide/vue';
import { DialogDescription, DialogTitle } from 'radix-vue';
import ShadowAdmissionPicker from '@/features/shadow-roster/ShadowAdmissionPicker.vue';
import ShadowAdmissionReview from '@/features/shadow-roster/ShadowAdmissionReview.vue';
import type { Character } from '@/shared/api/charactersApi';
import { guildsApi, type ShadowAdmissionSelection, type UserGuildItem } from '@/shared/api/guildsApi';
import { Button, Label, Select, Spinner } from '@/shared/ui';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';

const props = defineProps<{
  character: Character;
  gameId: number;
}>();

const guilds = ref<UserGuildItem[]>([]);
const selectedId = ref('');
const selectedGuild = computed(() => guilds.value.find(guild => String(guild.id) === selectedId.value));
const options = computed(() => guilds.value.map(guild => ({
  value: String(guild.id),
  label: guild.name,
})));
const open = ref(false);
const sending = ref(false);
const sent = ref(false);
const error = ref('');
const shadowId = ref<number | null>(null);
const selection = ref<ShadowAdmissionSelection | null>(null);
let active = true;
let closeTimer: ReturnType<typeof setTimeout>;

watch(() => props.gameId, async (gameId, _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  guilds.value = [];
  try {
    const list = await guildsApi.getMyGuildsForGame(gameId);
    if (current) guilds.value = list.filter(guild => guild.can_invite);
  } catch {
    // Право приглашать подтверждается списком гильдий от сервера.
  }
}, { immediate: true });

watch(open, (isOpen) => {
  clearTimeout(closeTimer);
  if (!isOpen) return;
  const [firstGuild] = guilds.value;
  selectedId.value = guilds.value.length === 1 && firstGuild ? String(firstGuild.id) : '';
  shadowId.value = null;
  selection.value = null;
  error.value = '';
  sent.value = false;
});

watch(selectedId, () => {
  shadowId.value = null;
  selection.value = null;
  error.value = '';
});

const canSend = computed(() => (
  selectedGuild.value != null
  && !sending.value
  && !sent.value
  && (!shadowId.value || selection.value?.shadow_character_id === shadowId.value)
));

async function sendInvitation() {
  const guild = selectedGuild.value;
  if (!guild || !canSend.value) return;
  sending.value = true;
  error.value = '';
  try {
    await guildsApi.sendGuildInvitation(
      guild.id,
      props.character.id,
      shadowId.value ? selection.value ?? {} : {},
    );
    if (active) {
      sent.value = true;
      closeTimer = setTimeout(() => { open.value = false; }, 1500);
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось отправить приглашение.';
  } finally {
    sending.value = false;
  }
}

onBeforeUnmount(() => {
  active = false;
  clearTimeout(closeTimer);
});
</script>

<template>
  <ResponsiveModal
    v-if="guilds.length"
    v-model:open="open"
    :dismissible="!sending"
    class="reading-theme"
  >
    <template #trigger>
      <Button class="min-h-11 rounded-lg">
        <ShieldPlus aria-hidden="true" />
        Пригласить в гильдию
      </Button>
    </template>

    <div class="grid min-w-0 gap-5">
      <div class="grid gap-1.5">
        <DialogTitle class="text-xl font-semibold tracking-tight">Приглашение в гильдию</DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground wrap-anywhere">
          {{ props.character.name }} получит приглашение и уведомление.
        </DialogDescription>
        <HistoryRetentionNote kind="applications" />
      </div>
      <div v-if="guilds.length > 1" class="grid gap-2">
        <Label for="invite-guild">Гильдия</Label>
        <Select
          id="invite-guild"
          v-model="selectedId"
          :options="options"
          :disabled="sending || sent"
          placeholder="Выберите гильдию"
          content-class="reading-theme"
        />
      </div>
      <div v-else-if="selectedGuild" class="grid gap-1 rounded-xl border bg-muted/30 px-4 py-3">
        <span class="text-xs text-muted-foreground">Гильдия</span>
        <span class="text-sm font-semibold wrap-anywhere">{{ selectedGuild.name }}</span>
      </div>
      <ShadowAdmissionPicker
        v-if="selectedGuild?.can_link_shadow_members"
        v-model="shadowId"
        :guild-id="selectedGuild.id"
        :character-id="props.character.id"
        :disabled="sending || sent"
        content-class="reading-theme"
      />
      <ShadowAdmissionReview
        v-if="selectedGuild?.can_link_shadow_members && shadowId"
        v-model="selection"
        :guild-id="selectedGuild.id"
        :character-id="shadowId"
      />
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="sent" role="status" class="flex items-center gap-2 text-sm font-medium">
        <Check class="size-4" aria-hidden="true" />
        Приглашение отправлено.
      </p>
      <div class="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button variant="outline" :disabled="sending" @click="open = false">
          {{ sent ? 'Закрыть' : 'Отмена' }}
        </Button>
        <Button :disabled="!canSend" @click="sendInvitation">
          <Spinner v-if="sending" class="size-4 text-current" />
          {{ sending ? 'Отправка…' : 'Отправить приглашение' }}
        </Button>
      </div>
    </div>
  </ResponsiveModal>
</template>
