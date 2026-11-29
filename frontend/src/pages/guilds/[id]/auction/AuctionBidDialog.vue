<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { DialogTitle } from 'radix-vue';
import { guildAuctionApi, type GuildAuctionContext, type GuildAuctionLot } from '@/shared/api/guildAuctionApi';
import { parseDkpCostInput } from '@/shared/lib/dkpValidation';
import { Button, Input, Label, Select } from '@/shared/ui';
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';

const props = defineProps<{
  guildId: number;
  lot: GuildAuctionLot | null;
  context: GuildAuctionContext;
}>();
const emit = defineEmits<{ placed: [lot: GuildAuctionLot] }>();
const open = defineModel<boolean>('open', { required: true });
const amount = ref('');
const characterId = ref('');
const saving = ref(false);
const error = ref('');
const minimum = computed(() => Math.max(props.lot?.start_price ?? 0, (props.lot?.current_bid_amount ?? 0) + 1));
const characters = computed(() => (props.context.my_characters ?? []).map(character => ({
  value: String(character.id),
  label: character.name,
})));

watch(open, visible => {
  if (!visible) return;
  amount.value = String(minimum.value);
  characterId.value = characters.value.length === 1 ? characters.value[0]!.value : '';
  error.value = '';
});

async function submit() {
  if (!props.lot || saving.value) return;
  const value = parseDkpCostInput(amount.value);
  if (value == null || value < minimum.value) {
    error.value = `Минимальная ставка — ${minimum.value.toLocaleString('ru-RU')} ДКП.`;
    return;
  }
  if (characters.value.length > 1 && !characterId.value) {
    error.value = 'Выберите персонажа, от имени которого делается ставка.';
    return;
  }
  error.value = '';
  saving.value = true;
  try {
    const updated = await guildAuctionApi.bid(props.guildId, props.lot.id, value, characterId.value ? Number(characterId.value) : null);
    open.value = false;
    emit('placed', updated);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сделать ставку.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <ResponsiveModal v-model:open="open" size="medium" class="reading-theme" :dismissible="!saving" :aria-describedby="undefined">
    <DialogTitle class="text-xl font-semibold tracking-tight">Сделать ставку</DialogTitle>
    <form v-if="lot" class="mt-4 grid gap-4" @submit.prevent="submit">
      <div class="grid gap-2 rounded-xl bg-muted/50 p-4">
        <p class="font-semibold wrap-anywhere">{{ lot.item?.name || 'Лот #' + lot.id }}</p>
        <p class="text-sm text-muted-foreground">
          Минимум {{ minimum.toLocaleString('ru-RU') }} ДКП · Ваш баланс {{ (context.my_dkp_balance ?? 0).toLocaleString('ru-RU') }} ДКП
        </p>
      </div>
      <div class="grid gap-1.5">
        <Label for="bid-amount">Ставка ДКП</Label>
        <Input id="bid-amount" v-model="amount" inputmode="numeric" :disabled="saving" />
      </div>
      <div v-if="characters.length > 1" class="grid gap-1.5">
        <Label for="bid-character">Персонаж</Label>
        <Select
          id="bid-character"
          v-model="characterId"
          :options="characters"
          :disabled="saving"
          placeholder="Выберите персонажа"
          content-class="reading-theme"
        />
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" :disabled="saving" @click="open = false">Отмена</Button>
        <Button type="submit" :disabled="saving">{{ saving ? 'Отправка…' : 'Сделать ставку' }}</Button>
      </div>
    </form>
  </ResponsiveModal>
</template>
