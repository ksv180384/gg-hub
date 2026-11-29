<script setup lang="ts">
import { computed, ref } from 'vue';
import { Check, Link2, ThumbsDown, ThumbsUp, Undo2, X } from '@lucide/vue';
import ShadowAdmissionReview from '@/features/shadow-roster/ShadowAdmissionReview.vue';
import { guildsApi, type GuildApplicationItem, type ShadowAdmissionSelection } from '@/shared/api/guildsApi';
import { Button, Spinner } from '@/shared/ui';

const props = defineProps<{
  application: GuildApplicationItem;
  canReview: boolean;
  canLink: boolean;
}>();
const emit = defineEmits<{ updated: [entry: GuildApplicationItem] }>();
const selection = ref<ShadowAdmissionSelection | null>(null);
const error = ref('');
type Vote = 'like' | 'dislike';
type Decision = 'approve' | 'link' | 'reject' | 'revoke';
const busy = ref<Vote | Decision | null>(null);
const votes = [
  { value: 'like', icon: ThumbsUp, label: 'Поставить лайк', count: 'likes_count' },
  { value: 'dislike', icon: ThumbsDown, label: 'Поставить дизлайк', count: 'dislikes_count' },
] as const;
const pending = computed(() => props.canReview && props.application.status === 'pending');
const invitation = computed(() => props.canReview && props.application.status === 'invitation');

async function vote(value: Vote) {
  if (busy.value) return;
  const entry = props.application;
  error.value = '';
  busy.value = value;
  try {
    const updated = entry.my_vote === value
      ? await guildsApi.removeGuildApplicationVote(entry.guild_id, entry.id)
      : await guildsApi.voteGuildApplication(entry.guild_id, entry.id, value);
    emit('updated', {
      ...entry,
      likes_count: updated.likes_count,
      dislikes_count: updated.dislikes_count,
      my_vote: updated.my_vote,
    });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сохранить голос.';
  } finally {
    busy.value = null;
  }
}

async function decide(action: Decision) {
  if (busy.value || !(action === 'revoke' ? invitation.value : pending.value)) return;
  const transfer = action === 'link' ? selection.value : null;
  if (action === 'link' && !(props.canLink && transfer && props.application.shadow_character_id)) return;
  const entry = props.application;
  busy.value = action;
  error.value = '';
  try {
    let updated: GuildApplicationItem;
    if (action === 'revoke') {
      updated = await guildsApi.revokeGuildInvitation(entry.guild_id, entry.id);
    } else if (action === 'reject') {
      updated = await guildsApi.rejectGuildApplication(entry.guild_id, entry.id);
    } else {
      updated = await guildsApi.approveGuildApplication(entry.guild_id, entry.id, transfer ?? {});
    }
    emit('updated', {
      ...entry,
      status: updated.status,
      kind: updated.kind ?? entry.kind,
      reviewed_at: updated.reviewed_at,
      revoked_by_character: updated.revoked_by_character ?? entry.revoked_by_character,
    });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сохранить решение.';
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div class="grid gap-4 border-t px-5 py-4 sm:px-7">
    <ShadowAdmissionReview
      v-if="pending && canLink && application.shadow_character_id"
      v-model="selection"
      :guild-id="application.guild_id"
      :character-id="application.shadow_character_id"
    />
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div role="group" aria-label="Голоса участников" class="grid gap-1.5">
        <span class="text-xs font-medium text-muted-foreground">Голоса участников</span>
        <div class="flex gap-1.5">
          <Button
            v-for="item in votes"
            :key="item.value"
            size="sm"
            :variant="application.my_vote === item.value ? 'secondary' : 'outline'"
            :aria-pressed="application.my_vote === item.value"
            :aria-label="item.label"
            :title="item.label"
            :disabled="!!busy"
            class="min-h-10 gap-2 rounded-lg tabular-nums"
            @click="vote(item.value)"
          >
            <component :is="busy === item.value ? Spinner : item.icon" aria-hidden="true" />
            {{ application[item.count] ?? 0 }}
          </Button>
        </div>
      </div>
      <div v-if="pending" class="grid w-full gap-2 min-[28rem]:flex min-[28rem]:w-auto min-[28rem]:flex-wrap">
        <Button variant="outline" class="min-h-10" :disabled="!!busy" @click="decide('reject')">
          <X aria-hidden="true" />
          Отклонить
        </Button>
        <Button
          :variant="canLink && application.shadow_character_id ? 'outline' : 'default'"
          class="min-h-10"
          :disabled="!!busy"
          @click="decide('approve')"
        >
          <Check aria-hidden="true" />
          {{ application.shadow_character_id ? 'Принять без переноса' : 'Принять заявку' }}
        </Button>
        <Button
          v-if="canLink && application.shadow_character_id"
          class="min-h-10"
          :disabled="!selection || !!busy"
          @click="decide('link')"
        >
          <Link2 aria-hidden="true" />
          Принять и связать
        </Button>
      </div>
      <Button
        v-if="invitation"
        variant="outline"
        class="min-h-10 w-full min-[28rem]:w-auto"
        :disabled="!!busy"
        @click="decide('revoke')"
      >
        <Undo2 aria-hidden="true" />
        Отозвать приглашение
      </Button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </div>
</template>
