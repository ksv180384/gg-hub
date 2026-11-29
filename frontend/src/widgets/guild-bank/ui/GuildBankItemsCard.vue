<script setup lang="ts">
import { ChevronRight, Ellipsis, Layers, Package, Plus, Search } from '@lucide/vue';
import { itemHasActiveGrants } from '@/features/guild-bank';
import type { GuildBankItem } from '@/shared/api/guildBankApi';
import {
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
} from '@/shared/ui';

defineProps<{
  items: GuildBankItem[];
  filteredItems: GuildBankItem[];
  selectedItemId: number | null;
  canAddItems: boolean;
  canDeleteItems: boolean;
  dkpEnabled: boolean;
}>();

const itemsSearch = defineModel<string>('itemsSearch', { required: true });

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
        <label v-if="items.length" class="relative block">
          <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            v-model="itemsSearch"
            type="search"
            aria-label="Поиск по предметам"
            placeholder="Поиск по предметам"
            class="h-10 rounded-lg pl-9"
          />
        </label>
      </header>

      <div v-if="!items.length" class="grid justify-items-center gap-3 border-t px-5 py-10 text-center">
        <span class="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Package class="size-5" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium">В хранилище пока нет предметов.</p>
      </div>
      <div v-else-if="!filteredItems.length" class="grid justify-items-center gap-3 border-t p-6 text-center">
        <p role="status" class="text-sm text-muted-foreground">Предметы не найдены.</p>
        <Button variant="outline" size="sm" @click="itemsSearch = ''">Сбросить поиск</Button>
      </div>
      <ul v-else aria-label="Предметы в хранилище" class="divide-y border-t">
        <li
          v-for="item in filteredItems"
          :key="item.id"
          class="relative flex min-w-0 items-center gap-1 pr-2 sm:pr-3"
          :class="selectedItemId === item.id ? 'bg-muted/55' : 'hover:bg-muted/25'"
        >
          <button
            type="button"
            :aria-pressed="selectedItemId === item.id"
            :aria-labelledby="'bank-item-' + item.id"
            :aria-describedby="'bank-item-details-' + item.id"
            class="group flex min-w-0 flex-1 items-center justify-between gap-2 px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:pl-5"
            @click="emit('select', item.id)"
          >
            <span class="grid min-w-0 gap-1.5">
              <span :id="'bank-item-' + item.id" class="text-sm font-semibold wrap-anywhere">{{ item.name }}</span>
              <span
                :id="'bank-item-details-' + item.id"
                class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
              >
                <span v-if="item.tier" class="inline-flex min-w-0 max-w-full items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    class="size-2 shrink-0 rounded-full bg-muted-foreground"
                    :style="{ backgroundColor: item.tier.color ?? undefined }"
                  />
                  <span class="wrap-anywhere">{{ item.tier.name }}</span>
                </span>
                <span>{{ item.quantity == null ? 'Без лимита' : 'Остаток ' + item.quantity.toLocaleString('ru-RU') }}</span>
                <span v-if="dkpEnabled && item.dkp_cost != null">{{ item.dkp_cost.toLocaleString('ru-RU') }} ДКП</span>
                <span>Выдано {{ item.grants_count ?? 0 }}</span>
              </span>
            </span>
            <ChevronRight class="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
          </button>
          <DropdownMenu v-if="canAddItems || canDeleteItems">
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="size-9 shrink-0 rounded-lg"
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
