<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ChartNoAxesColumnIncreasing, Shield } from '@lucide/vue';
import { guildsApi, type UserPollItem } from '@/shared/api/guildsApi';
import { useAuthStore } from '@/stores/auth';
import GuildPollCard from '@/widgets/guild-polls/ui/GuildPollCard.vue';
import HeaderDrawer from './HeaderDrawer.vue';

defineProps<{
  polls: UserPollItem[];
  loading: boolean;
  error: string;
  unvotedCount: number;
}>();
const open = defineModel<boolean>('open', { required: true });
const emit = defineEmits<{
  'poll-updated': [poll: UserPollItem];
  retry: [];
}>();
const auth = useAuthStore();
const dateFormat = computed(() => new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: auth.user?.timezone || undefined,
}));
const busy = ref<Record<number, boolean>>({});
const errors = ref<Record<number, string>>({});

async function refresh(poll: UserPollItem) {
  delete errors.value[poll.id];
  try {
    const updated = await guildsApi.getGuildPoll(poll.guild_id, poll.id);
    emit('poll-updated', { ...poll, ...updated });
  } catch {
    errors.value[poll.id] = 'Не удалось обновить результаты голосования.';
  }
}

async function vote(poll: UserPollItem, optionId: number | null, characterId: number) {
  if (busy.value[poll.id] || poll.is_closed) return;
  busy.value[poll.id] = true;
  delete errors.value[poll.id];
  try {
    if (optionId === null) {
      await guildsApi.withdrawGuildPollVote(poll.guild_id, poll.id, characterId);
    } else {
      await guildsApi.voteGuildPoll(poll.guild_id, poll.id, optionId, characterId);
    }
    await refresh(poll);
  } catch (cause) {
    errors.value[poll.id] = cause instanceof Error ? cause.message : 'Не удалось отправить голос.';
  } finally {
    busy.value[poll.id] = false;
  }
}
</script>

<template>
  <HeaderDrawer
    v-model:open="open"
    title="Голосования"
    :icon="ChartNoAxesColumnIncreasing"
    :count="unvotedCount"
    :subtitle="unvotedCount ? 'Ожидают вашего голоса · ' + unvotedCount : undefined"
    :loading="loading && !polls.length"
    :error="error"
    :empty="!polls.length"
    empty-text="Пока нет голосований."
    @retry="emit('retry')"
  >
    <div class="grid gap-3">
      <GuildPollCard
        v-for="poll in polls"
        :key="poll.id"
        :poll="poll"
        :characters="poll.guild ? poll.my_characters ?? [] : []"
        :permissions="[]"
        :busy="!!busy[poll.id]"
        :error="errors[poll.id]"
        :date-format="dateFormat"
        @vote="vote"
        @refresh="refresh"
      >
        <template v-if="poll.guild" #guild>
          <RouterLink
            :to="{ name: 'guild-polls', params: { id: poll.guild_id } }"
            class="reading-link inline-flex max-w-full items-center gap-1.5 text-xs font-medium"
            @click="open = false"
          >
            <Shield class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="wrap-anywhere">{{ poll.guild.name }}</span>
          </RouterLink>
        </template>
      </GuildPollCard>
    </div>
  </HeaderDrawer>
</template>
