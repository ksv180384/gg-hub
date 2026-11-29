<script setup lang="ts">
import { computed, ref } from 'vue';
import { guildsApi, type GuildRosterMember, type RaidItem } from '@/shared/api/guildsApi';
import { Button, Input, Label, SearchableSelect, Select } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{
  guildId: number;
  raid: RaidItem | null;
  parentId: number | null;
  raids: RaidItem[];
  roster: GuildRosterMember[];
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const name = ref(props.raid?.name ?? '');
const description = ref(props.raid?.description ?? '');
const parent = ref(String(props.raid?.parent_id ?? props.parentId ?? 'root'));
const leader = ref<number | null>(props.raid?.leader_character_id ?? null);
const error = ref('');
const saving = ref(false);

const leaders = computed(() => props.roster
  .filter(member => member.user_id != null)
  .map(member => ({ value: member.character_id, label: member.name }))
  .sort((a, b) => a.label.localeCompare(b.label, 'ru')));
const parents = computed(() => {
  const options = [{ value: 'root', label: 'Верхний уровень', disabled: false }];
  function visit(raids: RaidItem[], ancestors: string[]) {
    for (const raid of raids) {
      if (raid.id === props.raid?.id) continue;
      const path = [...ancestors, raid.name];
      const disabled = !!raid.members_count || path.length >= 5;
      const reason = raid.members_count ? ' · есть участники' : ' · предел вложенности';
      options.push({ value: String(raid.id), label: path.join(' / ') + (disabled ? reason : ''), disabled });
      if (raid.children) visit(raid.children, path);
    }
  }
  visit(props.raids, []);
  return options;
});

async function submit() {
  if (saving.value) return;
  error.value = '';
  if (!name.value.trim()) {
    error.value = 'Введите название рейда.';
    return;
  }
  const payload = {
    name: name.value.trim(),
    description: description.value.trim() || null,
    parent_id: parent.value === 'root' ? null : Number(parent.value),
    leader_character_id: leader.value,
  };
  saving.value = true;
  try {
    if (props.raid) {
      await guildsApi.updateGuildRaid(props.guildId, props.raid.id, payload);
    } else {
      await guildsApi.createGuildRaid(props.guildId, payload);
    }
    emit('saved');
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сохранить рейд.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <TitledModal
    open
    :title="raid ? 'Редактировать рейд' : 'Новый рейд'"
    :subtitle="raid?.name"
    :busy="saving"
    @close="emit('close')"
  >
    <form id="raid-form" novalidate class="grid gap-5" @submit.prevent="submit">
      <div class="grid gap-1.5">
        <Label for="raid-name">Название рейда</Label>
        <Input id="raid-name" v-model="name" required maxlength="255" placeholder="Например, Основной состав" :disabled="saving" />
      </div>
      <div class="grid gap-1.5">
        <Label for="raid-description">Описание <span class="font-normal text-muted-foreground">(необязательно)</span></Label>
        <textarea
          id="raid-description"
          v-model="description"
          rows="2"
          maxlength="5000"
          :disabled="saving"
          class="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-ring"
        />
      </div>
      <div class="grid gap-4 rounded-xl border bg-muted/20 p-3 sm:p-4">
        <div class="grid min-w-0 gap-1.5">
          <Label for="raid-parent">Родительский рейд</Label>
          <Select
            id="raid-parent"
            v-model="parent"
            :options="parents"
            :disabled="saving || parents.length === 1"
            content-class="reading-theme"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="raid-leader">Лидер рейда</Label>
          <SearchableSelect
            trigger-id="raid-leader"
            modal
            :model-value="leader"
            :options="leaders"
            :disabled="saving"
            placeholder="Не назначен"
            clear-label="Не назначен"
            search-placeholder="Найти персонажа"
            content-class="reading-theme"
            @update:model-value="leader = $event == null ? null : Number($event)"
          />
        </div>
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </form>
    <template #footer>
      <Button variant="outline" :disabled="saving" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="raid-form" :disabled="saving">
        {{ saving ? 'Сохранение…' : raid ? 'Сохранить' : 'Создать рейд' }}
      </Button>
    </template>
  </TitledModal>
</template>
