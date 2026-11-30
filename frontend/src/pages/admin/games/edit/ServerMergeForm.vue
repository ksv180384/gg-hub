<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Merge } from '@lucide/vue';
import type { Server, ServerMergePayload } from '@/shared/api/gamesApi';
import { Button, Label, Select } from '@/shared/ui';
import ServerDetailsFields from './ServerDetailsFields.vue';

const props = defineProps<{
  localizationId: number;
  servers: Server[];
  canCreate: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  submit: [payload: ServerMergePayload];
  cancel: [];
}>();

const target = ref(props.canCreate ? 'new' : '');
const details = ref({ name: '', slug: '' });
const selected = ref<number[]>([]);
const options = computed(() => [
  ...(props.canCreate ? [{ value: 'new', label: 'Создать новый сервер' }] : []),
  ...props.servers.map(server => ({ value: String(server.id), label: `${server.name} · ${server.slug}` })),
]);
const sources = computed(() => props.servers.filter(server => String(server.id) !== target.value));
const selectedSources = computed(() => sources.value.filter(server => selected.value.includes(server.id)));
const newTarget = computed(() => target.value === 'new');
const existingTarget = computed(() => props.servers.find(server => String(server.id) === target.value));
const destination = computed(() => newTarget.value ? details.value.name.trim() : existingTarget.value?.name);
const canSubmit = computed(() => {
  if (newTarget.value) {
    return props.canCreate
      && details.value.name.trim().length > 0
      && details.value.slug.trim().length > 0
      && selectedSources.value.length >= 2;
  }
  return Boolean(existingTarget.value) && selectedSources.value.length >= 1;
});

watch(target, value => {
  selected.value = selected.value.filter(id => String(id) !== value);
});

function submit() {
  if (!canSubmit.value || props.busy) return;
  const source_server_ids = selectedSources.value.map(server => server.id);
  if (newTarget.value) {
    emit('submit', {
      source_server_ids,
      new_server: { name: details.value.name.trim(), slug: details.value.slug.trim() },
    });
  } else if (existingTarget.value) {
    emit('submit', { source_server_ids, target_server_id: existingTarget.value.id });
  }
}
</script>

<template>
  <form class="rounded-xl border bg-muted/20 p-4 sm:p-5" @submit.prevent="submit">
    <fieldset :disabled="busy" class="min-w-0 space-y-4">
      <legend class="mb-1 flex items-center gap-2 font-semibold">
        <Merge class="size-4" aria-hidden="true" />
        Объединение серверов
      </legend>
      <div class="space-y-1.5">
        <Label :for="`target-${localizationId}`">Куда перенести данные</Label>
        <Select
          :id="`target-${localizationId}`"
          v-model="target"
          :options="options"
          :disabled="busy"
          placeholder="Выберите целевой сервер"
        />
      </div>
      <ServerDetailsFields
        v-if="newTarget"
        v-model="details"
        :id-prefix="`merge-${localizationId}`"
      />
      <fieldset class="space-y-2">
        <legend class="text-sm font-medium">Исходные серверы</legend>
        <p class="text-xs text-muted-foreground">
          {{ newTarget ? 'Выберите минимум два сервера.' : 'Выберите один или несколько серверов.' }}
          Персонажи, гильдии, конст-пати и связи с группами серверов перейдут на целевой сервер.
          Исходные серверы станут неактивными.
        </p>
        <div class="grid gap-2 sm:grid-cols-2">
          <label
            v-for="server in sources"
            :key="server.id"
            class="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-sm has-checked:border-primary/60 has-checked:bg-primary/5"
          >
            <input
              v-model="selected"
              type="checkbox"
              :value="server.id"
              class="size-4 shrink-0 accent-primary"
            />
            <span class="min-w-0 break-all">
              <span class="block font-medium">{{ server.name }}</span>
              <span class="block text-xs text-muted-foreground">{{ server.slug }}</span>
            </span>
          </label>
        </div>
      </fieldset>
      <div v-if="selectedSources.length && destination" class="break-words text-sm" aria-live="polite">
        {{ selectedSources.map(server => server.name).join(', ') }} → <strong>{{ destination }}</strong>
      </div>
      <div class="flex flex-wrap gap-2 border-t pt-4">
        <Button type="submit" :disabled="busy || !canSubmit">
          {{ busy ? 'Запускаем…' : 'Запустить объединение' }}
        </Button>
        <Button variant="ghost" :disabled="busy" @click="emit('cancel')">Отмена</Button>
      </div>
    </fieldset>
  </form>
</template>
