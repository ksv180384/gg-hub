<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import type { UnwrapNestedRefs } from 'vue';
import { DialogTitle, DialogDescription } from 'radix-vue';
import { Button } from '@/shared/ui';
import type { GuildRouletteModel } from '@/features/guild-roulette';
import WheelDurationField from './WheelDurationField.vue';

const props = defineProps<{
  open: boolean;
  model: UnwrapNestedRefs<GuildRouletteModel>;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

function onOpenChange(value: boolean) {
  emit('update:open', value);
}
</script>

<template>
  <ResponsiveModal
    :open="open"
    @update:open="onOpenChange"
    :aria-describedby="undefined"
  >
    <DialogTitle class="text-lg font-semibold">
      Настройки рулетки
    </DialogTitle>
    <DialogDescription class="text-sm text-muted-foreground">
      Эти настройки влияют на общий розыгрыш для всех участников комнаты.
    </DialogDescription>

    <div class="pt-2">
      <WheelDurationField
        v-model="props.model.wheelSpinDurationSeconds"
        :countdown-seconds="props.model.wheelSpinCountdownSeconds"
        :disabled="props.model.isWheelSpinning"
        @blur="props.model.clampWheelSpinSecondsField"
      />
    </div>

    <label
      class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/35"
      :class="{ 'cursor-not-allowed opacity-60': props.model.isWheelSpinning }"
    >
      <input
        v-model="props.model.eliminationMode"
        type="checkbox"
        class="mt-0.5 size-4 rounded border-border accent-primary"
        :disabled="props.model.isWheelSpinning"
      />
      <span class="grid gap-1">
        <span class="font-medium text-foreground">На убывание</span>
        <span class="text-muted-foreground">
          Выпавший персонаж исключается из колеса. Розыгрыш продолжается,
          пока не останется один победитель.
        </span>
      </span>
    </label>

    <label
      class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/35"
      :class="{ 'cursor-not-allowed opacity-60': props.model.isWheelSpinning }"
    >
      <input
        v-model="props.model.useDkpCoefficients"
        type="checkbox"
        class="mt-0.5 size-4 rounded border-border accent-primary"
        :disabled="props.model.isWheelSpinning"
      />
      <span class="grid gap-1">
        <span class="font-medium text-foreground">Учитывать коэффициенты</span>
        <span class="text-muted-foreground">
          Размер сектора персонажа зависит от его коэффициента. У участников не из гильдии вес равен 1.
        </span>
      </span>
    </label>

    <div class="flex justify-end gap-2 pt-2">
      <Button variant="outline" @click="onOpenChange(false)">
        Закрыть
      </Button>
    </div>
  </ResponsiveModal>
</template>

