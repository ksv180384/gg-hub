<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { onMounted, ref } from 'vue';
import { ArrowUpRight, ChevronLeft, ChevronRight, Package } from '@lucide/vue';
import { guildBankApi, type GuildBankGrant } from '@/shared/api/guildBankApi';
import { Button, Card } from '@/shared/ui';

const props = defineProps<{ guildId: number; characterId: number }>();
const grants = ref<GuildBankGrant[]>([]);
const page = ref(1);
const lastPage = ref(1);
const requestedPage = ref(1);
const loading = ref(true);
const error = ref('');
const dates = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

async function load(nextPage: number) {
  requestedPage.value = nextPage;
  loading.value = true;
  error.value = '';
  try {
    const result = await guildBankApi.listMemberGrants(props.guildId, props.characterId, nextPage);
    if (nextPage > result.meta.last_page) {
      await load(result.meta.last_page);
      return;
    }
    grants.value = result.data;
    page.value = result.meta.current_page;
    lastPage.value = result.meta.last_page;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось загрузить предметы участника.';
  } finally {
    loading.value = false;
  }
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dates.format(date);
}

onMounted(() => load(1));
</script>

<template>
  <Card class="min-w-0 rounded-2xl shadow-none">
    <section aria-labelledby="member-grants">
      <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
        <h2 id="member-grants" class="text-lg font-semibold tracking-tight">Предметы от гильдии</h2>
        <RouterLink
          :to="{ name: 'guild-bank', params: { id: guildId } }"
          class="reading-link inline-flex min-h-9 items-center gap-1.5 rounded text-sm"
        >
          Открыть хранилище
          <ArrowUpRight class="size-3.5" aria-hidden="true" />
        </RouterLink>
      </header>
      <HistoryRetentionNote kind="grants" class="px-5 pb-4 sm:px-6" />
      <div class="border-t" :aria-busy="loading">
        <div v-if="error" class="grid justify-items-start gap-3 p-5">
          <p role="alert" class="text-sm text-destructive">{{ error }}</p>
          <Button variant="outline" size="sm" @click="load(requestedPage)">Повторить</Button>
        </div>
        <p v-if="loading && !grants.length" role="status" class="p-5 text-sm text-muted-foreground">Загрузка предметов…</p>
        <div v-else-if="!error && !grants.length" class="flex items-center gap-3 px-5 py-6 text-muted-foreground sm:px-6">
          <Package class="size-5 shrink-0" aria-hidden="true" />
          <p class="text-sm">Пока нет полученных предметов.</p>
        </div>
        <ul v-if="grants.length" aria-label="Выданные предметы" class="divide-y">
          <li v-for="grant in grants" :key="grant.id" class="grid gap-1.5 px-5 py-4 sm:px-6">
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div class="flex min-w-0 items-baseline gap-2">
                <span
                  v-if="grant.item?.tier?.color"
                  class="size-2 shrink-0 self-center rounded-full"
                  :style="{ backgroundColor: grant.item.tier.color }"
                  :title="grant.item.tier.name"
                />
                <span class="text-sm font-semibold wrap-anywhere">
                  {{ grant.item?.name ?? `Предмет #${grant.guild_bank_item_id}` }}
                </span>
                <span v-if="grant.quantity && grant.quantity > 1" class="shrink-0 text-xs text-muted-foreground">
                  ×{{ grant.quantity }}
                </span>
              </div>
              <span v-if="grant.dkp_charged != null || grant.item?.dkp_cost != null" class="text-xs font-medium tabular-nums">
                {{ grant.dkp_charged ?? grant.item?.dkp_cost }} ДКП
              </span>
            </div>
            <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <time v-if="grant.granted_at" :datetime="grant.granted_at">{{ formatDate(grant.granted_at) }}</time>
              <span v-if="grant.granted_by_character?.name" class="wrap-anywhere">
                Выдал {{ grant.granted_by_character.name }}
              </span>
            </div>
            <p v-if="grant.reason?.trim()" class="text-sm whitespace-pre-wrap text-muted-foreground wrap-anywhere">
              {{ grant.reason }}
            </p>
          </li>
        </ul>
        <nav v-if="lastPage > 1" aria-label="Страницы выдач" class="flex items-center justify-between gap-2 border-t px-5 py-3 sm:px-6">
          <span role="status" class="text-sm tabular-nums text-muted-foreground">Страница {{ page }} из {{ lastPage }}</span>
          <div class="flex gap-2">
            <Button
              variant="outline"
              size="icon"
              class="size-10"
              aria-label="Предыдущая страница выдач"
              :disabled="loading || page === 1"
              @click="load(page - 1)"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              class="size-10"
              aria-label="Следующая страница выдач"
              :disabled="loading || page === lastPage"
              @click="load(page + 1)"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </nav>
      </div>
    </section>
  </Card>
</template>
