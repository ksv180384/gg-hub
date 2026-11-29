<script setup lang="ts">
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import type { UnwrapNestedRefs } from 'vue';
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
  <TitledModal :open="open" title="Настройки рулетки" size="compact" @close="onOpenChange(false)">
    <div class="grid gap-3">
      <div class="pt-2">
        <WheelDurationField
          v-model="props.model.wheelSpinDurationSeconds"
          :countdown-seconds="props.model.wheelSpinCountdownSeconds"
          :disabled="!props.model.canEditWheelEntries"
          @blur="props.model.clampWheelSpinSecondsField"
        />
      </div>

      <label
        class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/35"
        :class="{ 'cursor-not-allowed opacity-60': !props.model.canEditWheelEntries }"
      >
        <input
          v-model="props.model.eliminationMode"
          type="checkbox"
          class="mt-0.5 size-4 rounded border-border accent-primary"
          :disabled="!props.model.canEditWheelEntries"
        />
        <span class="grid gap-1">
          <span class="font-medium text-foreground">На выбывание</span>
          <span class="text-muted-foreground">
            Выпавший персонаж исключается из колеса. Розыгрыш продолжается,
            пока не останется один победитель.
          </span>
        </span>
      </label>

      <label
        class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/35"
        :class="{ 'cursor-not-allowed opacity-60': !props.model.canEditWheelEntries }"
      >
        <input
          v-model="props.model.useDkpCoefficients"
          type="checkbox"
          class="mt-0.5 size-4 rounded border-border accent-primary"
          :disabled="!props.model.canEditWheelEntries"
        />
        <span class="grid gap-1">
          <span class="font-medium text-foreground">Учитывать коэффициенты</span>
          <span class="text-muted-foreground">
            В обычном розыгрыше больший коэффициент увеличивает шанс выиграть, в режиме на выбывание — уменьшает шанс выбыть.
          </span>
        </span>
      </label>
    </div>
    <template #footer>
      <Button variant="outline" @click="onOpenChange(false)">
        Закрыть
      </Button>
    </template>
  </TitledModal>
</template>

