<script setup lang="ts">
import { ChevronRight, Coins, Ellipsis, Layers, Package, Plus, Search } from '@lucide/vue';
import BankItemTier from './BankItemTier.vue';
import { grantedQuantity, itemHasActiveGrants } from '@/features/guild-bank';
import type { GuildBankItem } from '@/shared/api/guildBankApi';
import {
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Select,
  type SelectOption,
} from '@/shared/ui';

defineProps<{
  items: GuildBankItem[];
  filteredItems: GuildBankItem[];
  tierOptions: SelectOption[];
  selectedItemId: number | null;
  canAddItems: boolean;
  canDeleteItems: boolean;
  dkpEnabled: boolean;
}>();

const itemsSearch = defineModel<string>('itemsSearch', { required: true });

const tierFilter = defineModel<string>('tierFilter', { required: true });

function resetFilters() {
  itemsSearch.value = '';
  tierFilter.value = 'all';
}

const emit = defineEmits<{
  create: [];
  openTiers: [];
  select: [itemId: number];
  restock: [item: GuildBankItem];
  edit: [item: GuildBankItem];
  delete: [item: GuildBankItem];
}>();
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <section aria-labelledby="bank-items-title">
      <header class="grid gap-4 p-4 sm:p-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="bank-items-title" class="text-lg font-semibold tracking-tight">Предметы</h2>
          <div v-if="canAddItems" class="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" class="min-h-9 rounded-lg" @click="emit('openTiers')">
              <Layers aria-hidden="true" />
              Тиры
            </Button>
            <Button size="sm" class="min-h-9 rounded-lg" @click="emit('create')">
              <Plus aria-hidden="true" />
              Добавить
            </Button>
          </div>
        </div>
        <div v-if="items.length" class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]">
          <label class="relative block">
            <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              v-model="itemsSearch"
              type="search"
              aria-label="Поиск по предметам"
              placeholder="Поиск по предметам"
              class="h-10 rounded-lg pl-9"
            />
          </label>
          <div class="min-w-0">
            <Label for="bank-tier-filter" class="sr-only">Фильтр по тиру</Label>
            <Select
              id="bank-tier-filter"
              v-model="tierFilter"
              :options="tierOptions"
              trigger-class="h-10 w-full rounded-lg"
              content-class="reading-theme"
            />
          </div>
        </div>
      </header>

      <div v-if="!items.length" class="grid justify-items-center gap-3 border-t px-5 py-10 text-center">
        <span class="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Package class="size-5" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium">В хранилище пока нет предметов.</p>
      </div>
      <div v-else-if="!filteredItems.length" class="grid justify-items-center gap-3 border-t p-6 text-center">
        <p role="status" class="text-sm text-muted-foreground">Предметы не найдены.</p>
        <Button variant="outline" size="sm" @click="resetFilters">
          {{ tierFilter === 'all' ? 'Сбросить поиск' : 'Сбросить фильтры' }}
        </Button>
      </div>
      <ul v-else aria-label="Предметы в хранилище" class="item-grid grid gap-3 border-t p-4 sm:p-5">
        <li
          v-for="item in filteredItems"
          :key="item.id"
          class="bank-item-surface stock-card relative grid min-w-0 rounded-xl border bg-card"
          :style="{ '--tier-color': item.tier?.color ?? 'var(--muted)' }"
        >
          <button
            type="button"
            :aria-pressed="selectedItemId === item.id"
            :aria-labelledby="'bank-item-' + item.id"
            :aria-describedby="'bank-item-details-' + item.id"
            class="group flex min-w-0 flex-col items-start gap-3 rounded-xl p-4 text-left focus-visible:outline-2 focus-visible:outline-ring"
            @click="emit('select', item.id)"
          >
            <span class="max-w-full" :class="(canAddItems || canDeleteItems) && 'pr-8'">
              <BankItemTier :tier="item.tier" />
            </span>
            <span :id="'bank-item-' + item.id" class="text-base leading-snug font-semibold wrap-anywhere">{{ item.name }}</span>
            <span v-if="item.description?.trim()" class="line-clamp-2 text-sm text-muted-foreground wrap-anywhere">
              {{ item.description }}
            </span>
            <span
              :id="'bank-item-details-' + item.id"
              class="mt-auto flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-3 text-xs text-muted-foreground"
            >
              <span class="font-medium text-foreground">{{ item.quantity == null ? 'Без лимита' : 'Остаток ' + item.quantity.toLocaleString('ru-RU') }}</span>
              <span v-if="dkpEnabled && item.dkp_cost != null" class="inline-flex items-center gap-1">
                <Coins class="size-3.5" aria-hidden="true" />
                {{ item.dkp_cost.toLocaleString('ru-RU') }} ДКП
              </span>
              <span>Выдано за 3 месяца: {{ grantedQuantity(item) }}</span>
              <ChevronRight class="ml-auto size-4 shrink-0 group-hover:text-foreground" aria-hidden="true" />
            </span>
          </button>
          <DropdownMenu v-if="canAddItems || canDeleteItems">
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="absolute top-2 right-2 size-9 rounded-lg"
                :aria-label="'Действия с предметом «' + item.name + '»'"
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="reading-theme min-w-48">
              <DropdownMenuItem v-if="canAddItems" @select="emit('restock', item)">Пополнить остаток</DropdownMenuItem>
              <DropdownMenuItem v-if="canAddItems" @select="emit('edit', item)">Редактировать</DropdownMenuItem>
              <DropdownMenuItem
                v-if="canDeleteItems"
                class="text-destructive focus:text-destructive"
                :disabled="itemHasActiveGrants(item)"
                :title="itemHasActiveGrants(item) ? 'Сначала отмените активные выдачи.' : undefined"
                @select="emit('delete', item)"
              >
                Удалить
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ul>
    </section>
  </Card>
</template>

<style scoped src="./bank-item-surface.css"></style>

<style scoped>
.item-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15.5rem), 1fr));
}

.stock-card:hover,
.stock-card:focus-within {
  box-shadow: 0 0 0 1px var(--border);
}
</style>
