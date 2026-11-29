<script setup lang="ts">
import { History, PackageOpen, Search, Undo2 } from '@lucide/vue';
import { formatBankDateTime } from '@/features/guild-bank';
import type { GuildBankGrant, GuildBankItem } from '@/shared/api/guildBankApi';
import { Button, Card, Input } from '@/shared/ui';

defineProps<{
  selectedItem: GuildBankItem;
  grants: GuildBankGrant[];
  filteredGrants: GuildBankGrant[];
  grantsLoading: boolean;
  grantsError: string;
  canGrantItems: boolean;
  revokingGrantId: number | null;
  dkpEnabled: boolean;
}>();

const grantsSearch = defineModel<string>('grantsSearch', { required: true });
const emit = defineEmits<{
  grant: [];
  retry: [];
  revoke: [grant: GuildBankGrant];
}>();
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <section aria-labelledby="bank-selected-item">
      <header class="grid gap-3 p-4 sm:p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-[1_1_10rem]">
            <h2 id="bank-selected-item" class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
              {{ selectedItem.name }}
            </h2>
            <p class="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground">
              <span
                v-if="selectedItem.tier?.color"
                aria-hidden="true"
                class="size-2 shrink-0 rounded-full"
                :style="{ backgroundColor: selectedItem.tier.color }"
              />
              <span class="wrap-anywhere">{{ selectedItem.tier?.name ?? 'Без тира' }}</span>
            </p>
          </div>
          <Button
            v-if="canGrantItems"
            size="sm"
            class="min-h-9 rounded-lg"
            :disabled="selectedItem.quantity === 0"
            @click="emit('grant')"
          >
            <PackageOpen aria-hidden="true" />
            Выдать
          </Button>
        </div>
        <p v-if="selectedItem.description?.trim()" class="text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
          {{ selectedItem.description }}
        </p>
        <dl class="mt-1 flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-muted/45 px-3 py-2.5">
          <div>
            <dt class="text-xs text-muted-foreground">Остаток</dt>
            <dd class="text-sm font-semibold tabular-nums">{{ selectedItem.quantity?.toLocaleString('ru-RU') ?? 'Без лимита' }}</dd>
          </div>
          <div v-if="dkpEnabled">
            <dt class="text-xs text-muted-foreground">Стоимость ДКП</dt>
            <dd class="text-sm font-semibold tabular-nums">{{ selectedItem.dkp_cost ?? 0 }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Выдано</dt>
            <dd class="text-sm font-semibold tabular-nums">{{ selectedItem.grants_count ?? (grantsLoading || grantsError ? '—' : grants.length) }}</dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="bank-history" class="border-t">
        <div class="grid gap-3 px-4 pt-4 sm:px-5">
          <h3 id="bank-history" class="text-base font-semibold tracking-tight">История выдач</h3>
          <label v-if="grants.length" class="relative block">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              v-model="grantsSearch"
              type="search"
              aria-label="Поиск по участникам"
              placeholder="Поиск по участникам"
              class="h-10 rounded-lg pl-9"
            />
          </label>
        </div>

        <p v-if="grantsLoading" role="status" class="px-4 py-5 text-sm text-muted-foreground sm:px-5">Загрузка истории…</p>
        <div v-else-if="grantsError" class="grid justify-items-start gap-3 p-4 sm:p-5">
          <p role="alert" class="text-sm text-destructive">{{ grantsError }}</p>
          <Button variant="outline" size="sm" @click="emit('retry')">Повторить</Button>
        </div>
        <p v-else-if="!grants.length" class="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground sm:px-5">
          <History class="size-4 shrink-0" aria-hidden="true" />
          По этому предмету пока нет выдач.
        </p>
        <div v-else-if="!filteredGrants.length" class="grid justify-items-start gap-3 p-4 sm:p-5">
          <p role="status" class="text-sm text-muted-foreground">Выдачи не найдены.</p>
          <Button variant="outline" size="sm" @click="grantsSearch = ''">Сбросить поиск</Button>
        </div>
        <ul v-else aria-label="Выдачи предмета" class="mt-3 divide-y border-t">
          <li v-for="grant in filteredGrants" :key="grant.id" class="flex items-start gap-2 px-4 py-3.5 sm:px-5">
            <div class="grid min-w-0 flex-1 gap-1">
              <p class="text-sm font-semibold wrap-anywhere">
                {{ grant.received_by_character?.name ?? `Персонаж #${grant.received_by_character_id}` }}
              </p>
              <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <time :datetime="grant.granted_at">{{ formatBankDateTime(grant.granted_at) }}</time>
                <span v-if="grant.granted_by_character?.name" class="wrap-anywhere">
                  Выдал {{ grant.granted_by_character.name }}
                </span>
                <span v-if="dkpEnabled && grant.dkp_charged != null" class="font-medium tabular-nums">
                  {{ grant.dkp_charged ? '−' + grant.dkp_charged : 0 }} ДКП
                </span>
                <span v-else-if="dkpEnabled && selectedItem.dkp_cost != null">
                  Стоимость {{ selectedItem.dkp_cost }} ДКП
                </span>
              </div>
              <p v-if="grant.reason?.trim()" class="text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
                {{ grant.reason }}
              </p>
            </div>
            <Button
              v-if="canGrantItems"
              variant="ghost"
              size="icon"
              class="size-9 shrink-0 rounded-lg text-muted-foreground hover:text-destructive"
              title="Вернуть предмет"
              :aria-label="'Вернуть предмет — ' + (grant.received_by_character?.name ?? '#' + grant.received_by_character_id)"
              :disabled="revokingGrantId === grant.id"
              @click="emit('revoke', grant)"
            >
              <Undo2 aria-hidden="true" />
            </Button>
          </li>
        </ul>
      </section>
    </section>
  </Card>
</template>
