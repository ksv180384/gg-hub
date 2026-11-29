<script setup lang="ts">
import { ref, type UnwrapNestedRefs } from 'vue';
import { Hourglass, RotateCw, Settings2, Timer } from '@lucide/vue';
import { Button, Card } from '@/shared/ui';
import { SpinWheel } from '@/widgets/spin-wheel';
import {
  type GuildRouletteModel,
  type WheelEntry,
} from '@/features/guild-roulette';
import type { GuildRouletteSpinWheelExpose } from '@/shared/lib/useGuildRouletteWheelSocket';
import EnrollmentToggleButton from './EnrollmentToggleButton.vue';
import RouletteWinnerBanner from './RouletteWinnerBanner.vue';
import SocketStatusMessage from './SocketStatusMessage.vue';
import RouletteSettingsDialog from './RouletteSettingsDialog.vue';
import WheelEntriesList from './WheelEntriesList.vue';

const props = defineProps<{
  model: UnwrapNestedRefs<GuildRouletteModel>;
}>();

const settingsOpen = ref(false);

function resolveUserColor(entry: WheelEntry) {
  return props.model.getEntryUserColor(entry);
}

function resolveCanRemove(entry: WheelEntry): boolean {
  if (entry.kind !== 'guild') return false;
  if (!props.model.canRemoveOwnCharacter) return false;
  return props.model.myCharactersOnWheel.some(
    (m) => m.character_id === entry.character_id
  );
}

function onRemoveGuildFromWheelList(characterId: number) {
  if (props.model.canManageRoulette) {
    props.model.removeGuildFromWheel(characterId);
    return;
  }
  props.model.removeOwnCharacterFromWheel(characterId);
}

function setSpinWheelRef(el: unknown) {
  props.model.setSpinWheelInstance(
    (el as GuildRouletteSpinWheelExpose | null) ?? null
  );
}

</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-5">
      <div>
        <h2 class="text-lg font-semibold tracking-tight">Колесо розыгрыша</h2>
        <SocketStatusMessage
          :socket-configured="model.socketConfigured"
          :socket-connect-error="model.socketConnectError"
          :remote-spin="model.remoteSpin"
        />
      </div>
      <div v-if="model.canManageRoulette" class="flex items-center gap-1.5">
        <EnrollmentToggleButton
          :enrollment-open="model.enrollmentOpen"
          :disabled="model.roundBusy"
          :remote-available="model.remoteSpin"
          @open="model.openEnrollment"
          @close="model.closeEnrollment"
        />
        <Button variant="outline" size="icon" aria-label="Настройки рулетки" @click="settingsOpen = true">
          <Settings2 aria-hidden="true" />
        </Button>
      </div>
    </header>
    <div class="roulette-stage grid min-w-0 gap-4 p-4 pt-6 sm:p-6">
      <div class="flex min-h-6 flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span>{{ model.eliminationMode ? 'На выбывание' : 'Один победитель' }}</span>
        <span v-if="model.enrollmentOpen" class="rounded-full bg-emerald-500/10 px-2 py-1 text-emerald-800 dark:text-emerald-300">Набор открыт</span>
        <span v-else-if="model.useDkpCoefficients">С учётом ДКП</span>
      </div>
      <SpinWheel
        :ref="setSpinWheelRef"
        :options="model.wheelOptions"
        :colors="model.wheelColors"
        :weights="model.wheelWeights"
        :duration="model.wheelSpinDurationMs"
        :remote-spin="model.remoteSpin"
        :spin-disabled="!model.canEditWheelEntries"
        @result="model.onSpinWheelResult"
        @spin-start="model.onSpinWheelStart"
        @spin-request="model.requestSpin"
      >
        <template #controls="{ start, spinning, seconds }">
          <div class="roulette-controls">
            <RouletteWinnerBanner
              v-if="model.showWheelWinnerBanner"
              :key="model.winnerDisplayKey"
              :winner-name="model.wheelSpinResult"
              @dismiss="model.dismissWheelWinnerBanner"
            />
            <div
              v-else
              class="flex h-[4.5rem] min-w-0 items-center gap-3 rounded-xl border border-border/65 bg-background/45 px-3 sm:px-4"
            >
              <component
                :is="spinning ? Timer : Hourglass"
                class="size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span v-if="spinning" role="timer" class="text-sm font-semibold tabular-nums">
                Вращение · {{ seconds }} с
              </span>
              <span v-else class="text-sm text-muted-foreground">
                <template v-if="!model.wheelEntries.length">
                  {{ model.canManageRoulette ? 'Добавьте участников, чтобы начать розыгрыш.' : 'На колесе пока нет участников.' }}
                </template>
                <template v-else-if="model.wheelSpinResult">Розыгрыш завершён</template>
                <template v-else>Ожидание розыгрыша</template>
              </span>
            </div>
            <Button
              v-if="model.canManageRoulette"
              size="lg"
              class="roulette-spin rounded-xl"
              :disabled="!model.canEditWheelEntries || !model.wheelEntries.length"
              @click="start"
            >
              <RotateCw aria-hidden="true" />
              Крутить
            </Button>
          </div>
        </template>
      </SpinWheel>
    </div>
    <div v-if="model.wheelEntries.length" class="border-t p-4 sm:p-5">
      <WheelEntriesList
        :entries="model.wheelEntries"
        :options="model.wheelOptions"
        :weights="model.wheelCoefficientValues"
        :colors="model.wheelColors"
        :show-coefficients="model.useDkpCoefficients"
        :can-edit-coefficients="model.canEditWheelEntries"
        :coefficient-draft="model.getWheelEntryDkpCoefficientDraft"
        :coefficient-error="
          (entry) =>
            entry.kind === 'guild'
              ? model.getDkpCoefficientError(entry.character_id)
              : model.getExternalDkpCoefficientError(entry.id)
        "
        :set-coefficient-draft="model.setWheelEntryDkpCoefficientDraft"
        :apply-coefficient="model.applyWheelEntryDkpCoefficient"
        :reset-coefficient="model.resetWheelEntryDkpCoefficient"
        :can-edit-wheel-entries="model.canEditWheelEntries"
        :resolve-can-remove="resolveCanRemove"
        :resolve-user-color="resolveUserColor"
        @remove-guild="onRemoveGuildFromWheelList"
        @remove-external="model.removeExternalFromWheel"
      />
    </div>
    <RouletteSettingsDialog v-if="model.canManageRoulette" v-model:open="settingsOpen" :model="model" />
  </Card>
</template>

<style scoped>
.roulette-stage {
  container-type: inline-size;
  background: radial-gradient(ellipse at 50% 43%, rgb(166 145 180 / 11%), transparent 68%);
}

.roulette-controls {
  display: grid;
  width: 100%;
  align-items: center;
  gap: 0.75rem;
}

@container (min-width: 26rem) {
  .roulette-controls:has(.roulette-spin) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
}
</style>
