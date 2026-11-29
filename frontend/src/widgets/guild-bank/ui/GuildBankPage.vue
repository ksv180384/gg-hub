<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { ArrowLeft, ArrowUpRight, Coins, History, Layers, Package, PackageCheck } from '@lucide/vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import { useGuildBank } from '@/features/guild-bank';
import { Button, Card, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildBankItemsCard from './GuildBankItemsCard.vue';
import GuildBankGrantsCard from './GuildBankGrantsCard.vue';
import GuildBankItemFormDialog from './GuildBankItemFormDialog.vue';
import GuildBankRestockDialog from './GuildBankRestockDialog.vue';
import GuildBankGrantFormDialog from './GuildBankGrantFormDialog.vue';
import GuildBankDeleteItemDialog from './GuildBankDeleteItemDialog.vue';
import GuildBankRevokeGrantDialog from './GuildBankRevokeGrantDialog.vue';
import GuildBankTiersDialog from './GuildBankTiersDialog.vue';
import GuildBankGrantDkpConfirmDialog from './GuildBankGrantDkpConfirmDialog.vue';

const props = defineProps<{ guildId: number }>();
const model = reactive(useGuildBank(props.guildId));
const viewingItem = ref(false);
const inventory = ref<HTMLElement | null>(null);
const backButton = ref<HTMLButtonElement | null>(null);
const stats = computed(() => [
  { label: 'Наименований', icon: Package, value: model.totalItemsCount },
  { label: 'На складе', icon: Layers, value: model.totalStockCount },
  { label: 'Выдано', icon: PackageCheck, value: model.totalGrantsCount },
  ...(model.dkpEnabled ? [{ label: 'Мои ДКП', icon: Coins, value: model.myDkpBalance }] : []),
]);

async function viewItem(id: number) {
  model.selectItem(id);
  viewingItem.value = true;
  await nextTick();
  if (backButton.value?.getClientRects().length) backButton.value.focus();
}

async function backToItems() {
  viewingItem.value = false;
  await nextTick();
  inventory.value?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
}
</script>

<template>
  <JournalFeed class="bank-page" aria-labelledby="guild-bank-heading">
    <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 id="guild-bank-heading" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        Хранилище гильдии
      </h1>
      <GuildIdentityLink v-if="model.guild?.name && !model.error" :guild="model.guild" />
    </header>

    <Card v-if="model.loading" role="status" class="grid gap-5 rounded-2xl p-5 shadow-none sm:p-7">
      <span class="sr-only">Загрузка хранилища…</span>
      <Skeleton class="h-14 w-full rounded-xl" />
      <Skeleton class="h-5 w-1/3" />
      <Skeleton class="h-5 w-2/3" />
    </Card>
    <Card v-else-if="model.error" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
      <p role="alert">{{ model.error }}</p>
      <Button variant="outline" @click="model.loadBank">Повторить</Button>
    </Card>
    <template v-else>
      <Card
        class="min-w-0 rounded-2xl shadow-none"
        :class="{ 'bank-summary-away': viewingItem && model.selectedItem }"
      >
        <div class="bank-summary">
          <dl aria-label="Сводка хранилища" class="bank-stats">
            <div v-for="stat in stats" :key="stat.label" class="grid min-w-0 content-start gap-1.5">
              <dt class="flex items-center gap-2 text-xs text-muted-foreground">
                <component :is="stat.icon" class="size-4 shrink-0" aria-hidden="true" />
                {{ stat.label }}
              </dt>
              <dd class="text-xl leading-none font-semibold tracking-tight tabular-nums sm:text-2xl">
                <template v-if="stat.value === Infinity">
                  <span aria-hidden="true">∞</span>
                  <span class="sr-only">Без ограничений</span>
                </template>
                <template v-else>{{ stat.value?.toLocaleString('ru-RU') ?? '—' }}</template>
              </dd>
            </div>
          </dl>
          <div v-if="model.dkpLedgerAvailable" class="bank-ledger border-t px-4 sm:px-6">
            <RouterLink
              :to="{ name: 'guild-bank-dkp-history', params: { id: guildId } }"
              class="reading-link inline-flex min-h-10 items-center gap-2 rounded text-sm"
            >
              <History class="size-4" aria-hidden="true" />
              История ДКП
              <ArrowUpRight class="size-3.5" aria-hidden="true" />
            </RouterLink>
          </div>
        </div>
      </Card>

      <div class="min-w-0">
        <div
          class="bank-panels grid items-start gap-5"
          :class="{ 'has-stock': model.items.length, 'viewing-item': viewingItem && model.selectedItem }"
        >
          <div ref="inventory" class="bank-inventory min-w-0">
            <GuildBankItemsCard
              v-model:items-search="model.itemsSearch"
              :items="model.items"
              :filtered-items="model.filteredItems"
              :selected-item-id="model.selectedItemId"
              :can-add-items="model.canAddItems"
              :can-delete-items="model.canDeleteItems"
              :dkp-enabled="model.dkpEnabled"
              @create="model.openCreateItem"
              @open-tiers="model.openTiersModal"
              @select="viewItem"
              @restock="model.openRestockModal"
              @edit="model.openEditItem"
              @delete="model.openDeleteItemDialog"
            />
          </div>
          <div v-if="model.selectedItem" class="bank-detail min-w-0">
            <button
              ref="backButton"
              type="button"
              class="bank-back mb-2 inline-flex min-h-10 items-center gap-2 rounded text-sm text-muted-foreground hover:text-foreground"
              @click="backToItems"
            >
              <ArrowLeft class="size-4" aria-hidden="true" />
              К предметам
            </button>
            <GuildBankGrantsCard
              v-model:grants-search="model.grantsSearch"
              :selected-item="model.selectedItem"
              :grants="model.grants"
              :filtered-grants="model.filteredGrants"
              :grants-loading="model.grantsLoading"
              :grants-error="model.grantsError"
              :can-grant-items="model.canGrantItems"
              :revoking-grant-id="model.revokingGrantId"
              :dkp-enabled="model.dkpEnabled"
              @retry="model.loadGrants(model.selectedItem.id)"
              @grant="model.openGrant"
              @revoke="model.openRevokeGrantDialog"
            />
          </div>
        </div>
      </div>
    </template>

    <GuildBankTiersDialog
      v-model:open="model.tiersModalOpen"
      v-model:form="model.tierForm"
      v-model:delete-dialog-open="model.deleteTierDialogOpen"
      :tiers="model.tiers"
      :tiers-loading="model.tiersLoading"
      :tiers-error="model.tiersError"
      :form-error="model.tierFormError"
      :saving="model.tierFormSaving"
      :tier-editing="model.tierEditing"
      :tier-pending-delete="model.tierPendingDelete"
      :delete-dialog-error="model.deleteTierDialogError"
      :deleting-tier-id="model.deletingTierId"
      @save="model.saveTier"
      @edit="model.openEditTier"
      @cancel-edit="model.cancelEditTier"
      @delete="model.openDeleteTierDialog"
      @confirm-delete="model.confirmDeleteTier"
      @close-delete="model.closeDeleteTierDialog"
    />

    <GuildBankItemFormDialog
      v-model:open="model.itemFormOpen"
      v-model:form="model.itemForm"
      :item-editing="model.itemEditing"
      :tiers="model.tiers"
      :dkp-enabled="model.dkpEnabled"
      :form-error="model.itemFormError"
      :saving="model.itemFormSaving"
      @save="model.saveItem"
    />

    <GuildBankRestockDialog
      v-if="model.restockItem"
      v-model:open="model.restockModalOpen"
      v-model:amount="model.restockAmount"
      :restock-item="model.restockItem"
      :form-error="model.restockError"
      :saving="model.restockSaving"
      @cancel="model.closeRestockModal"
      @save="model.saveRestock"
    />

    <GuildBankGrantFormDialog
      v-model:open="model.grantFormOpen"
      v-model:form="model.grantForm"
      :selected-item="model.selectedItem"
      :member-options="model.memberOptions"
      :roster-loading="model.rosterLoading"
      :roster-error="model.rosterError"
      :form-error="model.grantFormError"
      :saving="model.grantFormSaving"
      @save="model.saveGrant"
    />

    <GuildBankDeleteItemDialog
      v-model:open="model.deleteItemDialogOpen"
      :item-pending-delete="model.itemPendingDelete"
      :dialog-error="model.deleteItemDialogError"
      :loading="model.deletingItemId != null"
      @confirm="model.confirmDeleteItem"
      @close="model.closeDeleteItemDialog"
    />

    <GuildBankRevokeGrantDialog
      v-model:open="model.revokeDialogOpen"
      :grant-pending-revoke="model.grantPendingRevoke"
      :selected-item="model.selectedItem"
      :dialog-error="model.revokeDialogError"
      :loading="model.revokingGrantId != null"
      @confirm="model.confirmRevokeGrant"
      @close="model.closeRevokeDialog"
    />

    <GuildBankGrantDkpConfirmDialog
      v-model:open="model.grantNegativeConfirmOpen"
      :info="model.grantNegativeConfirmInfo"
      :saving="model.grantFormSaving"
      @confirm="model.confirmGrantWithNegativeBalance"
      @close="model.closeGrantNegativeConfirm"
    />
  </JournalFeed>
</template>

<style scoped>
.bank-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr));
  gap: 1.25rem;
  padding: clamp(1rem, 2.5vw, 1.5rem);
}

.bank-page {
  container-type: inline-size;
}

.bank-summary-away,
.bank-detail,
.viewing-item .bank-inventory {
  display: none;
}

.viewing-item .bank-detail {
  display: block;
}

@container (min-width: 48rem) {
  .bank-summary-away {
    display: block;
  }

  .bank-summary {
    display: flex;
    align-items: center;
  }

  .bank-stats {
    flex: 1;
  }

  .bank-ledger {
    border-top: 0;
    border-inline-start: 1px solid var(--border);
  }

  .bank-panels.has-stock {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  }

  .bank-detail,
  .viewing-item .bank-inventory {
    display: block;
  }

  .bank-back {
    display: none;
  }
}
</style>
