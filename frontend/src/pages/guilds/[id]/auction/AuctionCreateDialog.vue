<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, ref, watch } from 'vue';
import { DialogTitle } from 'radix-vue';
import { Plus, Trash2 } from '@lucide/vue';
import { guildAuctionApi, type GuildAuctionLot, type CreateGuildAuctionPayload } from '@/shared/api/guildAuctionApi';
import { guildBankApi, type GuildBankItem } from '@/shared/api/guildBankApi';
import { parseDkpCostInput } from '@/shared/lib/dkpValidation';
import { Button, Input, Label, SearchableSelect } from '@/shared/ui';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';

const props = defineProps<{ guildId: number }>();
const emit = defineEmits<{ created: [lots: GuildAuctionLot[]] }>();
const open = defineModel<boolean>('open', { required: true });
let rowId = 0;
function newRow() {
  return { key: ++rowId, itemId: null as number | null, quantity: '1', price: '' };
}
const rows = ref([newRow()]);
const items = ref<GuildBankItem[]>([]);
const options = computed(() => items.value.map(item => ({
  value: item.id,
  label: item.name,
  disabled: item.quantity === 0,
})));
const itemsById = computed(() => new Map(items.value.map(item => [item.id, item])));
const endsAt = ref('');
const loading = ref(false);
const loadError = ref('');
const error = ref('');
const saving = ref(false);
let requestId = 0;

async function loadItems() {
  const request = ++requestId;
  loading.value = true;
  loadError.value = '';
  try {
    const result = await guildBankApi.listItems(props.guildId);
    if (request === requestId) items.value = result;
  } catch (cause) {
    if (request === requestId) loadError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить предметы.';
  } finally {
    if (request === requestId) loading.value = false;
  }
}

watch(open, visible => {
  if (!visible) return;
  const date = new Date(Date.now() + 60 * 60 * 1000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  endsAt.value = local.toISOString().slice(0, 16);
  rows.value = [newRow()];
  error.value = '';
  items.value = [];
  void loadItems();
});

async function submit() {
  if (saving.value || loading.value || loadError.value) return;
  error.value = '';
  const end = new Date(endsAt.value);
  if (!Number.isFinite(end.getTime()) || end.getTime() <= Date.now()) {
    error.value = 'Укажите время окончания аукциона в будущем.';
    return;
  }
  const lots: CreateGuildAuctionPayload['lots'] = [];
  const reserved = new Map<number, number>();
  for (const row of rows.value) {
    const item = itemsById.value.get(row.itemId ?? 0);
    if (!item) {
      error.value = 'Выберите предмет для каждого лота.';
      return;
    }
    const quantity = Number(row.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
      error.value = 'Количество в лоте должно быть целым числом от 1 до 1 000 000.';
      return;
    }
    const total = (reserved.get(item.id) ?? 0) + quantity;
    if (item.quantity !== null && total > item.quantity) {
      error.value = `На складе недостаточно предметов «${item.name}».`;
      return;
    }
    reserved.set(item.id, total);
    const price = parseDkpCostInput(row.price);
    if (row.price.trim() && price === null) {
      error.value = 'Начальная стоимость должна быть целым неотрицательным числом до 1 000 000 000.';
      return;
    }
    lots.push({ guild_bank_item_id: item.id, quantity, start_price: price });
  }

  saving.value = true;
  try {
    const created = await guildAuctionApi.createLots(props.guildId, { ends_at: end.toISOString(), lots });
    open.value = false;
    emit('created', created);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось выставить лоты.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <ResponsiveModal v-model:open="open" size="large" class="reading-theme" :dismissible="!saving" :aria-describedby="undefined">
    <DialogTitle class="text-xl font-semibold tracking-tight">Добавить лоты</DialogTitle>
    <form novalidate class="mt-5 grid gap-4" @submit.prevent="submit">
      <HistoryRetentionNote kind="auction" />
      <div class="grid gap-1.5">
        <Label for="auction-ends-at">Окончание аукциона</Label>
        <Input id="auction-ends-at" v-model="endsAt" type="datetime-local" :disabled="saving" />
      </div>
      <div v-if="loadError" class="grid justify-items-start gap-2">
        <p role="alert" class="text-sm text-destructive">{{ loadError }}</p>
        <Button type="button" variant="outline" size="sm" @click="loadItems">Повторить</Button>
      </div>
      <p v-else-if="!loading && !items.length" role="status" class="text-sm text-muted-foreground">В хранилище пока нет предметов.</p>
      <fieldset v-for="(row, index) in rows" :key="row.key" :disabled="saving" class="grid min-w-0 gap-3 rounded-xl border p-4">
        <legend class="px-1.5 text-sm font-semibold">Лот {{ index + 1 }}</legend>
        <div class="flex items-end gap-2">
          <div class="grid min-w-0 flex-1 gap-1.5">
            <Label :for="'auction-item-' + row.key">Предмет</Label>
            <SearchableSelect
              :trigger-id="'auction-item-' + row.key"
              :model-value="row.itemId"
              :options="options"
              :loading="loading"
              :disabled="saving"
              placeholder="Выберите предмет"
              search-placeholder="Поиск по предметам"
              content-class="reading-theme"
              @update:model-value="row.itemId = $event == null ? null : Number($event)"
            />
          </div>
          <Button
            v-if="rows.length > 1"
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="'Удалить лот ' + (index + 1)"
            @click="rows.splice(index, 1)"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
        <p v-if="row.itemId" class="text-xs text-muted-foreground">
          На складе {{ itemsById.get(row.itemId)?.quantity?.toLocaleString('ru-RU') ?? '∞' }}
          · Цена в хранилище {{ itemsById.get(row.itemId)?.dkp_cost ?? 0 }} ДКП
        </p>
        <div class="grid grid-cols-2 gap-3">
          <div class="grid min-w-0 gap-1.5">
            <Label :for="'auction-quantity-' + row.key">Количество</Label>
            <Input :id="'auction-quantity-' + row.key" v-model="row.quantity" type="number" min="1" inputmode="numeric" />
          </div>
          <div class="grid min-w-0 gap-1.5">
            <Label :for="'auction-price-' + row.key">Цена старта, ДКП</Label>
            <Input
              :id="'auction-price-' + row.key"
              v-model="row.price"
              inputmode="numeric"
              :placeholder="String(itemsById.get(row.itemId ?? 0)?.dkp_cost ?? 0)"
            />
          </div>
        </div>
      </fieldset>
      <Button type="button" variant="outline" size="sm" class="justify-self-start" :disabled="saving || rows.length >= 20" @click="rows.push(newRow())">
        <Plus aria-hidden="true" />
        Ещё лот
      </Button>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" :disabled="saving" @click="open = false">Отмена</Button>
        <Button type="submit" :disabled="saving || loading || !!loadError || !items.length">
          {{ saving ? 'Выставление…' : 'Выставить' }}
        </Button>
      </div>
    </form>
  </ResponsiveModal>
</template>
