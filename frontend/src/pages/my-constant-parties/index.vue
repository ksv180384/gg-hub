<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { Gamepad2, Mail, Plus, UsersRound } from '@lucide/vue';
import {
  constantPartiesApi,
  type ConstantParty,
  type ConstantPartyInvitation,
} from '@/shared/api/constantPartiesApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useSiteContextStore } from '@/stores/siteContext';
import ConstantPartyCard from './ConstantPartyCard.vue';
import ConstantPartyInvitationRow from './ConstantPartyInvitationRow.vue';

const router = useRouter();
const siteContext = useSiteContextStore();
const parties = ref<ConstantParty[]>([]);
const invitations = ref<ConstantPartyInvitation[]>([]);
const loading = ref(true);
const error = ref('');
const notice = ref('');

async function load() {
  if (!siteContext.game) return;
  loading.value = true;
  error.value = '';
  try {
    const result = await constantPartiesApi.list(siteContext.game.id);
    parties.value = result.parties;
    invitations.value = result.invitations;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить конст пати.';
  } finally {
    loading.value = false;
  }
}

function removeInvitation(id: number) {
  invitations.value = invitations.value.filter(invitation => invitation.id !== id);
}

function accepted(id: number, partyId: number) {
  removeInvitation(id);
  void router.push({ name: 'constant-party-show', params: { id: partyId } });
}

function declined(invitation: ConstantPartyInvitation) {
  removeInvitation(invitation.id);
  const name = invitation.constant_party?.name;
  notice.value = name ? 'Приглашение в КП «' + name + '» отклонено.' : 'Приглашение отклонено.';
}

onMounted(load);
</script>

<template>
  <JournalFeed aria-labelledby="my-parties-title">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 id="my-parties-title" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        Мои КП
      </h1>
      <Button v-if="siteContext.game" as-child class="min-h-10 rounded-lg">
        <RouterLink :to="{ name: 'my-constant-parties-create' }">
          <Plus aria-hidden="true" />
          Создать КП
        </RouterLink>
      </Button>
    </header>
    <HistoryRetentionNote kind="parties" />

    <Card v-if="!siteContext.game" class="grid justify-items-center gap-3 rounded-2xl p-7 text-center shadow-none">
      <Gamepad2 class="size-7 text-muted-foreground" aria-hidden="true" />
      <p class="text-sm">Выберите игру, чтобы посмотреть свои КП.</p>
      <Button as-child variant="outline">
        <RouterLink :to="{ name: 'games' }">Выбрать игру</RouterLink>
      </Button>
    </Card>
    <div v-else-if="loading" role="status" class="grid gap-4 sm:grid-cols-2">
      <span class="sr-only">Загрузка КП…</span>
      <Skeleton v-for="n in 2" :key="n" class="h-36 rounded-2xl" />
    </div>
    <Card v-else-if="error" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" size="sm" @click="load">Повторить</Button>
    </Card>
    <template v-else>
      <section v-if="invitations.length" aria-labelledby="party-invitations-title" class="grid min-w-0 gap-3">
        <h2 id="party-invitations-title" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Mail class="size-5 text-muted-foreground" aria-hidden="true" />
          Приглашения
          <span aria-hidden="true" class="text-sm font-medium text-muted-foreground tabular-nums">{{ invitations.length }}</span>
        </h2>
        <Card class="min-w-0 rounded-2xl shadow-none">
          <ul class="divide-y">
            <ConstantPartyInvitationRow
              v-for="invitation in invitations"
              :key="invitation.id"
              :invitation="invitation"
              @accepted="accepted(invitation.id, $event)"
              @declined="declined(invitation)"
            />
          </ul>
        </Card>
      </section>
      <p v-if="notice" role="status" class="text-sm text-muted-foreground wrap-anywhere">{{ notice }}</p>

      <section aria-labelledby="party-list-title" class="grid min-w-0 gap-3">
        <h2 id="party-list-title" class="flex items-baseline gap-2 text-lg font-semibold tracking-tight">
          Постоянные группы
          <span v-if="parties.length" aria-hidden="true" class="text-sm font-medium text-muted-foreground tabular-nums">
            {{ parties.length }}
          </span>
        </h2>
        <ul v-if="parties.length" class="grid min-w-0 gap-3 lg:grid-cols-2">
          <li v-for="party in parties" :key="party.id" class="grid min-w-0">
            <ConstantPartyCard :party="party" />
          </li>
        </ul>
        <Card v-else class="grid justify-items-center gap-3 rounded-2xl px-4 py-9 text-center shadow-none">
          <span class="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
            <UsersRound class="size-5" aria-hidden="true" />
          </span>
          <p class="text-sm font-medium">Ваши персонажи пока не состоят в КП.</p>
          <p class="text-sm text-muted-foreground">Создайте группу или примите приглашение.</p>
        </Card>
      </section>
    </template>
  </JournalFeed>
</template>
