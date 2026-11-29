import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  guildBankApi,
  type GuildBankPageContext,
  type GuildBankItem,
  type GuildBankGrant,
  type GuildBankGrantDkpConfirmation,
  type GuildBankItemTier,
} from '@/shared/api/guildBankApi';
import { guildsApi, type Guild, type GuildRosterMember } from '@/shared/api/guildsApi';
import type { ApiError } from '@/shared/api/errors';
import { parseDkpCostInput } from '@/shared/lib/dkpValidation';

export const MAX_BANK_QUANTITY = 1_000_000_000;

export type GuildBankItemForm = {
  name: string;
  description: string;
  guild_bank_item_tier_id: string;
  dkp_cost: string;
  quantity: string;
};

export type GuildBankTierForm = {
  name: string;
  color: string;
};

export type GuildBankGrantForm = {
  quantity: string;
  received_by_character_id: string;
  reason: string;
};

export function formatBankDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function itemHasActiveGrants(item: GuildBankItem): boolean {
  return (item.grants_count ?? 0) > 0;
}

export function grantedQuantity(item: GuildBankItem): number {
  return item.granted_quantity ?? item.grants_count ?? 0;
}

function mergeGuildBankItem(previous: GuildBankItem, next: GuildBankItem): GuildBankItem {
  return {
    ...next,
    granted_quantity: next.granted_quantity ?? grantedQuantity(previous),
    grants_count: next.grants_count ?? previous.grants_count ?? 0,
    last_granted_at: next.last_granted_at ?? previous.last_granted_at,
  };
}

function resolveItemTierId(item: GuildBankItem): number | null {
  return item.guild_bank_item_tier_id ?? item.tier?.id ?? null;
}

function buildTierItemCounts(items: GuildBankItem[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of items) {
    const tierId = resolveItemTierId(item);
    if (tierId == null) continue;
    counts.set(tierId, (counts.get(tierId) ?? 0) + 1);
  }
  return counts;
}

function syncTierItemCounts(
  tiersList: GuildBankItemTier[],
  itemsList: GuildBankItem[],
): GuildBankItemTier[] {
  const counts = buildTierItemCounts(itemsList);
  return tiersList.map((tier) => ({
    ...tier,
    items_count: counts.get(tier.id) ?? 0,
  }));
}

export function useGuildBank(guildId: number) {
  const guild = ref<Guild | null>(null);
  let active = true;
  onBeforeUnmount(() => { active = false; });
  const loading = ref(true);
  const error = ref('');
  const items = ref<GuildBankItem[]>([]);
  const selectedItemId = ref<number | null>(null);
  const itemsSearch = ref('');
  const tierFilter = ref('all');
  const tierFilterOptions = computed(() => {
    const available = new Map<number, string>();
    for (const item of items.value) {
      const id = resolveItemTierId(item);
      if (id !== null) available.set(id, item.tier?.name ?? `Тир #${id}`);
    }
    return [
      { value: 'all', label: 'Все тиры' },
      ...Array.from(available, ([id, label]) => ({ value: String(id), label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true })),
      { value: 'none', label: 'Без тира' },
    ];
  });

  watch(tierFilterOptions, options => {
    if (!options.some(option => option.value === tierFilter.value)) tierFilter.value = 'all';
  });

  const grantsLoading = ref(false);
  const grantsError = ref('');
  const grants = ref<GuildBankGrant[]>([]);
  const grantsSearch = ref('');

  const myPermissionSlugs = ref<string[]>([]);
  const canAddItems = computed(() => myPermissionSlugs.value.includes('dobavliat-predmety'));
  const canDeleteItems = computed(() => myPermissionSlugs.value.includes('udaliat-predmety'));
  const canGrantItems = computed(() => myPermissionSlugs.value.includes('peredavat-predmety-polzovateliam'));
  const dkpEnabled = ref(false);
  const dkpLedgerAvailable = ref(false);
  const myDkpBalance = ref<number | null>(null);
  const grantNegativeConfirmOpen = ref(false);
  const grantNegativeConfirmInfo = ref<GuildBankGrantDkpConfirmation | null>(null);

  const tiers = ref<GuildBankItemTier[]>([]);
  const tiersLoading = ref(false);
  const tiersError = ref('');
  const tiersModalOpen = ref(false);
  const tierFormSaving = ref(false);
  const tierFormError = ref('');
  const tierForm = ref<GuildBankTierForm>({ name: '', color: '' });
  const tierEditing = ref<GuildBankItemTier | null>(null);
  const tierPendingDelete = ref<GuildBankItemTier | null>(null);
  const deleteTierDialogOpen = ref(false);
  const deleteTierDialogError = ref('');
  const deletingTierId = ref<number | null>(null);

  const itemFormOpen = ref(false);
  const itemFormSaving = ref(false);
  const itemFormError = ref('');
  const itemEditing = ref<GuildBankItem | null>(null);
  const itemForm = ref<GuildBankItemForm>({
    name: '',
    description: '',
    guild_bank_item_tier_id: '',
    dkp_cost: '',
    quantity: '',
  });

  const grantFormOpen = ref(false);
  const grantFormSaving = ref(false);
  const grantFormError = ref('');
  const revokingGrantId = ref<number | null>(null);
  const revokeDialogOpen = ref(false);
  const grantPendingRevoke = ref<GuildBankGrant | null>(null);
  const revokeDialogError = ref('');
  const deleteItemDialogOpen = ref(false);
  const itemPendingDelete = ref<GuildBankItem | null>(null);
  const deleteItemDialogError = ref('');
  const deletingItemId = ref<number | null>(null);

  const restockModalOpen = ref(false);
  const restockItem = ref<GuildBankItem | null>(null);
  const restockAmount = ref('');
  const restockSaving = ref(false);
  const restockError = ref('');

  const grantForm = ref<GuildBankGrantForm>({
    received_by_character_id: '',
    quantity: '1',
    reason: '',
  });

  const rosterMembers = ref<GuildRosterMember[]>([]);
  const rosterLoading = ref(false);
  const rosterError = ref('');
  const memberOptions = computed(() => rosterMembers.value.map(member => ({
    value: String(member.character_id),
    label: member.is_shadow ? `${member.name} · Без аккаунта` : member.name,
  })));

  async function loadRosterMembers() {
    if (!guildId || rosterLoading.value) return;
    rosterLoading.value = true;
    rosterError.value = '';
    try {
      const res = await guildsApi.getGuildRoster(guildId);
      rosterMembers.value = [...(res.members ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    } catch (e: unknown) {
      rosterMembers.value = [];
      rosterError.value = e instanceof Error ? e.message : 'Не удалось загрузить состав гильдии.';
    } finally {
      rosterLoading.value = false;
    }
  }

  function applyContext(context: GuildBankPageContext) {
    myPermissionSlugs.value = context.my_permission_slugs ?? [];
    dkpEnabled.value = context.dkp_enabled ?? false;
    dkpLedgerAvailable.value = context.dkp_ledger_available ?? context.dkp_enabled ?? false;
    myDkpBalance.value = context.my_dkp_balance ?? null;
  }

  async function loadPageContext() {
    if (!guildId) return;
    try {
      applyContext(await guildBankApi.getPageContext(guildId));
    } catch {
      myPermissionSlugs.value = [];
      dkpEnabled.value = false;
      dkpLedgerAvailable.value = false;
      myDkpBalance.value = null;
    }
  }

  async function ensureTiersLoaded() {
    if (tiersLoading.value || tiers.value.length) return;
    await loadTiers();
  }

  async function loadTiers() {
    if (!guildId) return;
    tiersLoading.value = true;
    tiersError.value = '';
    try {
      tiers.value = syncTierItemCounts(await guildBankApi.listTiers(guildId), items.value);
    } catch (e: unknown) {
      tiers.value = [];
      tiersError.value = e instanceof Error ? e.message : 'Не удалось загрузить тиры.';
    } finally {
      tiersLoading.value = false;
    }
  }

  async function loadBank() {
    loading.value = true;
    error.value = '';
    try {
      if (!Number.isSafeInteger(guildId) || guildId <= 0) {
        error.value = 'Нет доступа к хранилищу гильдии.';
        return;
      }
      const [context, stock] = await Promise.all([
        guildBankApi.getPageContext(guildId),
        guildBankApi.listItems(guildId),
      ]);
      if (!active) return;
      applyContext(context);
      items.value = stock;
      selectedItemId.value = null;
      void guildsApi.getGuild(guildId)
        .then(data => { guild.value = data; })
        .catch(() => { /* Название гильдии загружается независимо от хранилища. */ });
    } catch (cause) {
      const status = (cause as ApiError).status;
      error.value = status === 403 || status === 404
        ? 'Нет доступа к хранилищу гильдии.'
        : 'Не удалось загрузить хранилище.';
    } finally {
      loading.value = false;
    }
  }

  const selectedItem = computed(() => items.value.find((i) => i.id === selectedItemId.value) ?? null);

  const filteredItems = computed(() => {
    const q = itemsSearch.value.trim().toLowerCase();
    return items.value.filter(item => {
      const tier = String(resolveItemTierId(item) ?? 'none');
      return (tierFilter.value === 'all' || tier === tierFilter.value) && item.name.toLowerCase().includes(q);
    });
  });

  const filteredGrants = computed(() => {
    const q = grantsSearch.value.trim().toLowerCase();
    if (!q) return grants.value;
    return grants.value.filter((g) => {
      const name = (g.received_by_character?.name ?? '').toLowerCase();
      const grantedBy = (g.granted_by_character?.name ?? '').toLowerCase();
      const id = String(g.received_by_character_id);
      return name.includes(q) || grantedBy.includes(q) || id.includes(q);
    });
  });

  const totalItemsCount = computed(() => items.value.length);
  const totalStockCount = computed(() =>
    items.value.reduce((sum, item) => sum + (item.quantity ?? Infinity), 0),
  );
  const totalGrantsCount = computed(() =>
    items.value.reduce((sum, item) => sum + grantedQuantity(item), 0),
  );
  const tiersCount = computed(() => tiers.value.length);

  let grantsRequest = 0;

  async function loadGrants(itemId: number) {
    const request = ++grantsRequest;
    grantsLoading.value = true;
    grantsError.value = '';
    grants.value = [];
    try {
      const data = await guildBankApi.listItemGrants(guildId, itemId);
      if (request === grantsRequest && selectedItemId.value === itemId) grants.value = data;
    } catch {
      if (request === grantsRequest && selectedItemId.value === itemId) {
        grantsError.value = 'Не удалось загрузить историю выдач.';
      }
    } finally {
      if (request === grantsRequest) grantsLoading.value = false;
    }
  }

  function selectItem(itemId: number) {
    if (selectedItemId.value !== itemId) grantsSearch.value = '';
    selectedItemId.value = itemId;
    void loadGrants(itemId);
  }

  function openTiersModal() {
    tierForm.value = { name: '', color: '' };
    tierEditing.value = null;
    tierFormError.value = '';
    deleteTierDialogError.value = '';
    tiersModalOpen.value = true;
    tiers.value = syncTierItemCounts(tiers.value, items.value);
    if (!tiers.value.length && !tiersLoading.value) {
      void loadTiers();
    }
  }

  async function createTier() {
    if (!guildId) return;
    tierFormError.value = '';
    const name = tierForm.value.name.trim();
    const color = tierForm.value.color.trim();
    if (!name) {
      tierFormError.value = 'Укажите название тира.';
      return;
    }
    if (!color) {
      tierFormError.value = 'Укажите цвет тира.';
      return;
    }
    tierFormSaving.value = true;
    try {
      const created = await guildBankApi.createTier(guildId, { name, color });
      tiers.value = syncTierItemCounts(
        [...tiers.value, created].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        items.value,
      );
      tierForm.value = { name: '', color: '' };
    } catch (e: unknown) {
      tierFormError.value = e instanceof Error ? e.message : 'Не удалось добавить тир.';
    } finally {
      tierFormSaving.value = false;
    }
  }

  function openEditTier(tier: GuildBankItemTier) {
    tierEditing.value = tier;
    tierForm.value = {
      name: tier.name,
      color: tier.color ?? '',
    };
    tierFormError.value = '';
  }

  function cancelEditTier() {
    if (tierFormSaving.value) return;
    tierEditing.value = null;
    tierForm.value = { name: '', color: '' };
    tierFormError.value = '';
  }

  async function saveTier() {
    if (!guildId) return;
    if (!tierEditing.value) {
      await createTier();
      return;
    }

    tierFormError.value = '';
    const name = tierForm.value.name.trim();
    const color = tierForm.value.color.trim();
    if (!name) {
      tierFormError.value = 'Укажите название тира.';
      return;
    }
    if (!color) {
      tierFormError.value = 'Укажите цвет тира.';
      return;
    }

    const tierId = tierEditing.value.id;
    tierFormSaving.value = true;
    try {
      const updated = await guildBankApi.updateTier(guildId, tierId, { name, color });
      tiers.value = syncTierItemCounts(
        tiers.value
          .map((tier) => (tier.id === updated.id ? updated : tier))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        items.value,
      );
      items.value = items.value.map((item) =>
        item.guild_bank_item_tier_id === updated.id
          ? { ...item, tier: { ...updated } }
          : item
      );
      tierEditing.value = null;
      tierForm.value = { name: '', color: '' };
    } catch (e: unknown) {
      tierFormError.value = e instanceof Error ? e.message : 'Не удалось сохранить тир.';
    } finally {
      tierFormSaving.value = false;
    }
  }

  function openDeleteTierDialog(tier: GuildBankItemTier) {
    if ((tier.items_count ?? 0) > 0) return;
    tierPendingDelete.value = tier;
    deleteTierDialogError.value = '';
    deleteTierDialogOpen.value = true;
  }

  function closeDeleteTierDialog() {
    if (deletingTierId.value != null) return;
    deleteTierDialogOpen.value = false;
    tierPendingDelete.value = null;
    deleteTierDialogError.value = '';
  }

  async function confirmDeleteTier() {
    const tier = tierPendingDelete.value;
    if (!tier || !guildId) return;
    deletingTierId.value = tier.id;
    deleteTierDialogError.value = '';
    try {
      await guildBankApi.deleteTier(guildId, tier.id);
      tiers.value = tiers.value.filter((t) => t.id !== tier.id);
      items.value = items.value.map((item) =>
        item.guild_bank_item_tier_id === tier.id
          ? { ...item, guild_bank_item_tier_id: null, tier: null }
          : item
      );
      tiers.value = syncTierItemCounts(tiers.value, items.value);
      deleteTierDialogOpen.value = false;
      tierPendingDelete.value = null;
    } catch (e: unknown) {
      deleteTierDialogError.value = e instanceof Error ? e.message : 'Не удалось удалить тир.';
    } finally {
      deletingTierId.value = null;
    }
  }

  function openCreateItem() {
    itemEditing.value = null;
    itemForm.value = { name: '', description: '', guild_bank_item_tier_id: '', dkp_cost: '', quantity: '' };
    itemFormError.value = '';
    itemFormOpen.value = true;
    void ensureTiersLoaded();
  }

  function openEditItem(item: GuildBankItem) {
    itemEditing.value = item;
    itemForm.value = {
      name: item.name,
      description: item.description ?? '',
      guild_bank_item_tier_id: item.guild_bank_item_tier_id == null ? '' : String(item.guild_bank_item_tier_id),
      dkp_cost: item.dkp_cost == null ? '' : String(item.dkp_cost),
      quantity: item.quantity == null ? '' : String(item.quantity),
    };
    itemFormError.value = '';
    itemFormOpen.value = true;
    void ensureTiersLoaded();
  }

  async function saveItem() {
    if (!guildId) return;
    itemFormError.value = '';
    const name = itemForm.value.name.trim();
    if (!name) {
      itemFormError.value = 'Введите название предмета.';
      return;
    }
    let parsedDkpCost: number | null = null;
    if (dkpEnabled.value && itemForm.value.dkp_cost.trim()) {
      parsedDkpCost = parseDkpCostInput(itemForm.value.dkp_cost);
      if (parsedDkpCost === null) {
        itemFormError.value = 'Стоимость ДКП должна быть целым неотрицательным числом.';
        return;
      }
    }

    const rawQuantity = itemForm.value.quantity.trim();
    const quantity = rawQuantity === '' ? null : Number(rawQuantity);
    if (quantity != null && (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_BANK_QUANTITY)) {
      itemFormError.value = `Количество должно быть целым числом от 0 до ${MAX_BANK_QUANTITY.toLocaleString('ru-RU')}.`;
      return;
    }
    itemFormSaving.value = true;
    try {
      const tierId = Number(itemForm.value.guild_bank_item_tier_id);
      const payload = {
        name,
        description: itemForm.value.description.trim() || null,
        guild_bank_item_tier_id: tierId > 0 ? tierId : null,
        dkp_cost: parsedDkpCost,
        quantity,
      };
      if (itemEditing.value) {
        const updated = await guildBankApi.updateItem(guildId, itemEditing.value.id, payload);
        items.value = items.value.map((i) => (i.id === updated.id ? mergeGuildBankItem(i, updated) : i));
      } else {
        const created = await guildBankApi.createItem(guildId, payload);
        items.value = [...items.value, created].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        itemsSearch.value = '';
        tierFilter.value = 'all';
        grantsSearch.value = '';
        selectedItemId.value = created.id;
      }
      tiers.value = syncTierItemCounts(tiers.value, items.value);
      itemFormOpen.value = false;
    } catch (e: unknown) {
      itemFormError.value = e instanceof Error ? e.message : 'Не удалось сохранить предмет.';
    } finally {
      itemFormSaving.value = false;
    }
  }

  function openRestockModal(item: GuildBankItem) {
    restockItem.value = item;
    restockAmount.value = '1';
    restockError.value = '';
    restockModalOpen.value = true;
  }

  function closeRestockModal() {
    if (restockSaving.value) return;
    restockModalOpen.value = false;
    restockItem.value = null;
    restockAmount.value = '';
    restockError.value = '';
  }

  async function saveRestock() {
    if (!guildId || !restockItem.value) return;
    restockError.value = '';
    const add = Number(restockAmount.value.trim());
    if (!Number.isFinite(add) || add < 1 || !Number.isInteger(add)) {
      restockError.value = 'Укажите целое число не меньше 1.';
      return;
    }
    const item = restockItem.value;
    const current = item.quantity;
    const newQ = (current ?? 0) + add;
    if (newQ > MAX_BANK_QUANTITY) {
      restockError.value = `Итоговый остаток не может превышать ${MAX_BANK_QUANTITY.toLocaleString('ru-RU')}.`;
      return;
    }
    restockSaving.value = true;
    try {
      const updated = await guildBankApi.updateItem(guildId, item.id, { quantity: newQ });
      items.value = items.value.map((i) => (i.id === updated.id ? mergeGuildBankItem(i, updated) : i));
      restockModalOpen.value = false;
      restockItem.value = null;
      restockAmount.value = '';
    } catch (e: unknown) {
      restockError.value = e instanceof Error ? e.message : 'Не удалось обновить количество.';
    } finally {
      restockSaving.value = false;
    }
  }

  function openDeleteItemDialog(item: GuildBankItem) {
    if (itemHasActiveGrants(item)) return;
    itemPendingDelete.value = item;
    deleteItemDialogError.value = '';
    deleteItemDialogOpen.value = true;
  }

  function closeDeleteItemDialog() {
    if (deletingItemId.value != null) return;
    deleteItemDialogOpen.value = false;
    itemPendingDelete.value = null;
    deleteItemDialogError.value = '';
  }

  async function confirmDeleteItem() {
    const item = itemPendingDelete.value;
    if (!item || !guildId) return;
    deletingItemId.value = item.id;
    deleteItemDialogError.value = '';
    try {
      await guildBankApi.deleteItem(guildId, item.id);
      items.value = items.value.filter((i) => i.id !== item.id);
      tiers.value = syncTierItemCounts(tiers.value, items.value);
      if (selectedItemId.value === item.id) {
        grantsSearch.value = '';
        selectedItemId.value = items.value[0]?.id ?? null;
        grants.value = [];
      }
      deleteItemDialogOpen.value = false;
      itemPendingDelete.value = null;
    } catch (e: unknown) {
      deleteItemDialogError.value =
        e instanceof Error ? e.message : 'Не удалось удалить предмет.';
    } finally {
      deletingItemId.value = null;
    }
  }

  function openGrant() {
    if (!selectedItem.value) return;
    grantForm.value = { received_by_character_id: '', quantity: '1', reason: '' };
    grantFormError.value = '';
    grantFormOpen.value = true;
    if (rosterMembers.value.length === 0) {
      void loadRosterMembers();
    }
  }

  async function saveGrant(confirmNegativeBalance = false) {
    const itemId = selectedItem.value?.id;
    if (!guildId || !itemId || grantFormSaving.value) return;
    grantFormError.value = '';
    if (rosterMembers.value.length === 0) {
      await loadRosterMembers();
      if (grantFormSaving.value || !grantFormOpen.value) return;
    }
    const receivedId = Number(grantForm.value.received_by_character_id);
    if (!receivedId) {
      grantFormError.value = 'Укажите персонажа, который получил предмет.';
      return;
    }
    const quantity = Number(grantForm.value.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_BANK_QUANTITY) {
      grantFormError.value = 'Укажите целое количество от 1 до 1 000 000 000.';
      return;
    }
    const stock = selectedItem.value?.quantity;
    if (stock != null && quantity > stock) {
      grantFormError.value = `На складе доступно ${stock.toLocaleString('ru-RU')} шт.`;
      return;
    }
    const reasonTrimmed = grantForm.value.reason.trim();
    grantFormSaving.value = true;
    try {
      const created = await guildBankApi.createGrant(guildId, {
        guild_bank_item_id: itemId,
        received_by_character_id: receivedId,
        quantity,
        reason: reasonTrimmed === '' ? null : reasonTrimmed,
        confirm_negative_balance: confirmNegativeBalance,
      });
      const issued = created.quantity ?? quantity;
      if (selectedItemId.value === itemId) {
        if (grantsLoading.value || grantsError.value) void loadGrants(itemId);
        else grants.value = [created, ...grants.value.filter(grant => grant.id !== created.id)];
      }
      items.value = items.value.map(item => {
        if (item.id !== itemId) return item;
        const remaining = item.quantity == null ? null : Math.max(0, item.quantity - issued);
        return {
          ...item,
          granted_quantity: grantedQuantity(item) + issued,
          grants_count: (item.grants_count ?? 0) + 1,
          last_granted_at: created.granted_at,
          quantity: created.item?.quantity === undefined ? remaining : created.item.quantity,
        };
      });
      grantFormOpen.value = false;
      grantNegativeConfirmOpen.value = false;
      grantNegativeConfirmInfo.value = null;
      if (dkpEnabled.value) {
        await loadPageContext();
      }
    } catch (e: unknown) {
      const err = e as Error & { dkpConfirmation?: GuildBankGrantDkpConfirmation };
      if (err.dkpConfirmation?.requires_confirmation) {
        grantNegativeConfirmInfo.value = err.dkpConfirmation;
        grantNegativeConfirmOpen.value = true;
        grantFormError.value = '';
        return;
      }
      grantNegativeConfirmOpen.value = false;
      grantNegativeConfirmInfo.value = null;
      grantFormError.value = err instanceof Error ? err.message : 'Не удалось выдать предмет.';
    } finally {
      grantFormSaving.value = false;
    }
  }

  function closeGrantNegativeConfirm() {
    if (grantFormSaving.value) return;
    grantNegativeConfirmOpen.value = false;
    grantNegativeConfirmInfo.value = null;
  }

  async function confirmGrantWithNegativeBalance() {
    await saveGrant(true);
  }

  function openRevokeGrantDialog(grant: GuildBankGrant) {
    grantPendingRevoke.value = grant;
    revokeDialogError.value = '';
    revokeDialogOpen.value = true;
  }

  function closeRevokeDialog() {
    if (revokingGrantId.value != null) return;
    revokeDialogOpen.value = false;
    grantPendingRevoke.value = null;
    revokeDialogError.value = '';
  }

  async function confirmRevokeGrant() {
    const grant = grantPendingRevoke.value;
    const itemId = selectedItem.value?.id;
    if (!grant || !guildId || !itemId || revokingGrantId.value != null) return;
    revokingGrantId.value = grant.id;
    revokeDialogError.value = '';
    try {
      const returned = grant.quantity ?? 1;
      const { id: revokedId } = await guildBankApi.revokeGrant(guildId, grant.id);
      grants.value = grants.value.filter((g) => g.id !== revokedId);
      items.value = items.value.map((i) =>
        i.id === itemId
          ? {
              ...i,
              granted_quantity: Math.max(0, grantedQuantity(i) - returned),
              grants_count: Math.max(0, (i.grants_count ?? 0) - 1),
              quantity: i.quantity == null ? null : i.quantity + returned,
            }
          : i
      );
      revokeDialogOpen.value = false;
      grantPendingRevoke.value = null;
      if (dkpEnabled.value) {
        await loadPageContext();
      }
    } catch (e: unknown) {
      revokeDialogError.value =
        e instanceof Error ? e.message : 'Не удалось отменить выдачу.';
    } finally {
      revokingGrantId.value = null;
    }
  }

  onMounted(loadBank);

  return {
    guild,
    guildId,
    loadBank,
    loadGrants,
    loading,
    error,
    items,
    selectedItemId,
    itemsSearch,
    tierFilter,
    tierFilterOptions,
    grantsLoading,
    grantsError,
    grants,
    grantsSearch,
    canAddItems,
    canDeleteItems,
    canGrantItems,
    dkpEnabled,
    dkpLedgerAvailable,
    myDkpBalance,
    grantNegativeConfirmOpen,
    grantNegativeConfirmInfo,
    tiers,
    tiersLoading,
    tiersError,
    tiersModalOpen,
    tierForm,
    tierEditing,
    tierFormSaving,
    tierFormError,
    tierPendingDelete,
    deleteTierDialogOpen,
    deleteTierDialogError,
    deletingTierId,
    itemFormOpen,
    itemFormSaving,
    itemFormError,
    itemEditing,
    itemForm,
    grantFormOpen,
    grantFormSaving,
    grantFormError,
    revokingGrantId,
    revokeDialogOpen,
    grantPendingRevoke,
    revokeDialogError,
    deleteItemDialogOpen,
    itemPendingDelete,
    deleteItemDialogError,
    deletingItemId,
    restockModalOpen,
    restockItem,
    restockAmount,
    restockSaving,
    restockError,
    grantForm,
    rosterLoading,
    rosterError,
    memberOptions,
    selectedItem,
    filteredItems,
    filteredGrants,
    totalItemsCount,
    totalStockCount,
    totalGrantsCount,
    tiersCount,
    selectItem,
    openTiersModal,
    createTier,
    openEditTier,
    cancelEditTier,
    saveTier,
    openDeleteTierDialog,
    closeDeleteTierDialog,
    confirmDeleteTier,
    openCreateItem,
    openEditItem,
    saveItem,
    openRestockModal,
    closeRestockModal,
    saveRestock,
    openDeleteItemDialog,
    closeDeleteItemDialog,
    confirmDeleteItem,
    openGrant,
    saveGrant,
    closeGrantNegativeConfirm,
    confirmGrantWithNegativeBalance,
    openRevokeGrantDialog,
    closeRevokeDialog,
    confirmRevokeGrant,
  };
}
