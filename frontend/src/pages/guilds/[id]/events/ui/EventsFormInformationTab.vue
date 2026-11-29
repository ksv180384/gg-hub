<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxRoot,
  ComboboxViewport,
} from 'radix-vue';
import { ListTree } from '@lucide/vue';
import { Button, Input, Label } from '@/shared/ui';
import { eventHistoryTitlesApi, type EventHistoryTitleDto } from '@/shared/api/eventHistoryTitlesApi';

const title = defineModel<string>('title', { required: true });
const occurredAt = defineModel<string>('occurredAt', { required: true });
const description = defineModel<string>('description', { required: true });
const dkpBasePoints = defineModel<string>('dkpBasePoints', { required: true });
const props = defineProps<{
  dkpEnabled: boolean;
  distributeDkpToParticipants: boolean;
}>();
const emit = defineEmits<{
  applyTitleSuggestion: [suggestion: EventHistoryTitleDto];
  updateDistribution: [distribute: boolean];
  resolvingTitle: [pending: boolean];
  openEventTypes: [];
}>();

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const suggestions = ref<EventHistoryTitleDto[]>([]);
const open = ref(false);
const edited = ref(false);
const searchError = ref(false);
const query = ref<string | null>(null);

watch(query, (value, _, cleanup) => {
  if (value === null) return;
  let current = true;
  suggestions.value = [];
  searchError.value = false;
  emit('resolvingTitle', edited.value && props.dkpEnabled);
  const timer = window.setTimeout(async () => {
    try {
      const result = await eventHistoryTitlesApi.search(value, 10);
      if (!current) return;
      suggestions.value = result;
      if (edited.value) {
        const exact = result.find(s => s.name.trim().toLowerCase() === value.trim().toLowerCase());
        emit('updateDistribution', exact?.distribute_dkp_to_participants ?? false);
      }
    } catch {
      if (current) searchError.value = true;
    } finally {
      if (current) emit('resolvingTitle', false);
    }
  }, 160);
  cleanup(() => {
    current = false;
    clearTimeout(timer);
  });
});

function typeTitle(value: string) {
  title.value = value;
  edited.value = true;
  emit('updateDistribution', false);
  open.value = true;
  query.value = value;
}

function selectSuggestion(name: string) {
  const suggestion = suggestions.value.find(option => option.name === name);
  if (!suggestion) return;
  edited.value = false;
  open.value = false;
  query.value = null;
  emit('resolvingTitle', false);
  emit('applyTitleSuggestion', suggestion);
}

function setOpen(value: boolean) {
  open.value = value;
  if (value) query.value = title.value;
  else if (!edited.value) query.value = null;
}
</script>

<template>
  <section class="grid min-w-0 gap-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">Основная информация</h2>
      <Button type="button" variant="outline" size="sm" @click="emit('openEventTypes')">
        <ListTree aria-hidden="true" />
        Виды событий
      </Button>
    </div>
    <div class="grid gap-2">
      <Label for="history-title">Название события <span aria-hidden="true" class="text-primary">*</span></Label>
      <ComboboxRoot
        :open="open"
        :model-value="title"
        :search-term="title"
        :reset-search-term-on-blur="false"
        :reset-search-term-on-select="false"
        class="relative"
        @update:open="setOpen"
        @update:model-value="selectSuggestion"
      >
        <ComboboxAnchor>
          <ComboboxInput
            id="history-title"
            aria-required="true"
            autocomplete="off"
            maxlength="255"
            placeholder="Введите название или выберите вид события"
            class="h-9 w-full rounded-md border bg-muted/25 px-3 text-base placeholder:text-muted-foreground focus-visible:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 md:text-sm"
            @focus="setOpen(true)"
            @input="typeTitle(($event.target as HTMLInputElement).value)"
          />
        </ComboboxAnchor>
        <ComboboxContent
          v-if="suggestions.length"
          class="absolute z-20 mt-1 w-full rounded-lg border bg-popover text-popover-foreground shadow-md"
        >
          <ComboboxViewport class="max-h-52 overflow-auto p-1">
            <ComboboxItem
              v-for="suggestion in suggestions"
              :key="suggestion.id"
              :value="suggestion.name"
              class="cursor-pointer rounded-md px-3 py-2 text-sm wrap-anywhere data-[highlighted]:bg-accent"
            >
              {{ suggestion.name }}
            </ComboboxItem>
          </ComboboxViewport>
        </ComboboxContent>
      </ComboboxRoot>
      <p v-if="searchError && open" role="status" class="text-xs text-muted-foreground">
        Подсказки недоступны. Можно ввести название вручную.
      </p>
    </div>
    <div class="grid min-w-0 gap-4" :class="{ 'sm:grid-cols-2': dkpEnabled }">
      <div class="grid min-w-0 content-start gap-2">
        <Label for="history-date">Дата и время</Label>
        <Input id="history-date" v-model="occurredAt" type="datetime-local" aria-describedby="history-zone" class="min-w-0 dark:[color-scheme:dark]" />
        <p id="history-zone" class="text-xs text-muted-foreground">Часовой пояс · {{ zone }}</p>
      </div>
      <div v-if="dkpEnabled" class="grid min-w-0 content-start gap-2">
        <Label for="history-points">{{ distributeDkpToParticipants ? 'Общее количество ДКП события' : 'Очки ДКП за посещение' }}</Label>
        <Input id="history-points" v-model="dkpBasePoints" type="number" min="0" max="1000000000" step="1" placeholder="Не задано" />
      </div>
    </div>
    <div class="grid gap-2">
      <Label for="history-description">Описание</Label>
      <textarea
        id="history-description"
        v-model="description"
        rows="4"
        maxlength="5000"
        class="min-h-24 w-full resize-y rounded-md border border-border bg-muted/25 px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 md:text-sm"
        placeholder="Что важно знать об этом событии?"
      />
    </div>
  </section>
</template>
