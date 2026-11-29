<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, Crown, Plus, Shield } from '@lucide/vue';
import type { GuildRole } from '@/shared/api/guildsApi';
import { Button, Card, Label, Select } from '@/shared/ui';

const props = defineProps<{
  roles: GuildRole[];
  selectedId: number | null;
  canAdd: boolean;
}>();

const emit = defineEmits<{
  select: [roleId: number];
  create: [];
}>();

const options = computed(() => props.roles.map(role => ({
  value: String(role.id),
  label: role.name,
})));
</script>

<template>
  <Card class="min-w-0 self-start rounded-2xl p-3 shadow-none lg:sticky lg:top-[calc(var(--sticky-header-offset)+1rem)]">
    <div class="flex items-center justify-between gap-2 px-1 pb-3">
      <h2 class="flex items-baseline gap-2 font-semibold">
        Роли
        <span class="text-xs font-medium text-muted-foreground tabular-nums">{{ roles.length }}</span>
      </h2>
      <Button v-if="canAdd" variant="outline" size="sm" aria-label="Добавить роль" @click="emit('create')">
        <Plus aria-hidden="true" />
        Добавить
      </Button>
    </div>

    <template v-if="roles.length">
      <div class="lg:hidden">
        <Label for="guild-role-select" class="sr-only">Выберите роль</Label>
        <Select
          id="guild-role-select"
          :model-value="String(selectedId)"
          :options="options"
          trigger-class="h-10 min-w-0 rounded-lg"
          content-class="reading-theme max-w-[var(--radix-select-trigger-width)]"
          @update:model-value="emit('select', Number($event))"
        />
      </div>
      <ul class="hidden space-y-1 overflow-y-auto lg:block lg:max-h-[65dvh]" aria-label="Роли гильдии">
        <li v-for="role in roles" :key="role.id">
          <Button
            variant="ghost"
            class="h-auto min-h-11 w-full justify-start rounded-lg border px-3 py-2 text-left whitespace-normal"
            :class="selectedId === role.id
              ? 'border-primary/20 bg-primary/10 text-foreground'
              : 'border-transparent'"
            :aria-pressed="selectedId === role.id"
            @click="emit('select', role.id)"
          >
            <component :is="role.slug === 'leader' ? Crown : Shield" aria-hidden="true" />
            <span class="min-w-0 flex-1 wrap-anywhere">{{ role.name }}</span>
            <ChevronRight v-if="selectedId === role.id" aria-hidden="true" />
          </Button>
        </li>
      </ul>
    </template>
    <p v-else class="px-1 py-2 text-sm text-muted-foreground">В гильдии пока нет ролей.</p>
  </Card>
</template>
