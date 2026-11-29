<script setup lang="ts">
import { computed } from 'vue';
import { Check, Crown, Shield, Trash2 } from '@lucide/vue';
import { CheckboxIndicator, CheckboxRoot } from 'radix-vue';
import type { PermissionGroupDto } from '@/shared/api/accessApi';
import type { GuildRole } from '@/shared/api/guildsApi';
import { Button, Card, Spinner } from '@/shared/ui';

const props = defineProps<{
  role: GuildRole;
  groups: PermissionGroupDto[];
  canEdit: boolean;
  canDelete: boolean;
  saving: boolean;
  error?: string;
}>();

const emit = defineEmits<{
  toggle: [permissionId: number];
  delete: [];
}>();

const isLeader = computed(() => props.role.slug === 'leader');
const assigned = computed(() => new Set(props.role.permissions?.map(permission => permission.id)));

function isChecked(id: number) {
  return isLeader.value || assigned.value.has(id);
}
</script>

<template>
  <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
    <header class="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl border bg-muted/40">
          <component :is="isLeader ? Crown : Shield" class="size-5" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <h2 class="text-lg leading-tight font-semibold tracking-tight wrap-anywhere">{{ role.name }}</h2>
          <p aria-live="polite" class="mt-1 text-sm leading-snug text-muted-foreground">
            <span v-if="saving" class="flex items-center gap-2">
              <Spinner />
              Сохранение прав…
            </span>
            <template v-else-if="isLeader">У лидера всегда включены все права.</template>
            <template v-else-if="canEdit">Изменения прав сохраняются сразу.</template>
            <template v-else>Права доступны для просмотра.</template>
          </p>
        </div>
      </div>
      <Button
        v-if="canDelete"
        variant="ghost"
        size="sm"
        class="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
        :disabled="saving"
        title="Удалить роль"
        @click="emit('delete')"
      >
        <Trash2 aria-hidden="true" />
        <span class="sr-only sm:not-sr-only">Удалить роль</span>
      </Button>
    </header>
    <p v-if="error" role="alert" class="border-b bg-destructive/5 px-4 py-3 text-sm text-destructive sm:px-5">
      {{ error }}
    </p>
    <div v-if="groups.length" class="grid gap-5 p-4 sm:p-5">
      <section
        v-for="group in groups"
        :key="group.id"
        :aria-labelledby="'permission-group-' + group.id"
        class="min-w-0"
      >
        <div class="mb-2 flex items-baseline justify-between gap-3">
          <h3 :id="'permission-group-' + group.id" class="text-sm font-semibold wrap-anywhere">
            {{ group.name }}
          </h3>
          <span
            v-if="group.permissions?.length"
            class="shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            <span class="sr-only">Включено прав</span>
            {{ group.permissions.filter(permission => isChecked(permission.id)).length }} из {{ group.permissions.length }}
          </span>
        </div>
        <ul v-if="group.permissions?.length" class="divide-y overflow-hidden rounded-xl border">
          <li v-for="permission in group.permissions" :key="permission.id">
            <CheckboxRoot
              :checked="isChecked(permission.id)"
              :disabled="isLeader || !canEdit || saving"
              :aria-labelledby="'permission-name-' + permission.id"
              :aria-describedby="permission.description ? 'permission-description-' + permission.id : undefined"
              class="group flex min-h-11 w-full items-center gap-4 px-3 py-2.5 text-left enabled:cursor-pointer enabled:hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
              @update:checked="emit('toggle', permission.id)"
            >
              <span class="min-w-0 flex-1">
                <span :id="'permission-name-' + permission.id" class="block text-sm font-medium wrap-anywhere">
                  {{ permission.name }}
                </span>
                <span
                  v-if="permission.description"
                  :id="'permission-description-' + permission.id"
                  class="mt-0.5 block text-xs leading-relaxed text-muted-foreground wrap-anywhere"
                >
                  {{ permission.description }}
                </span>
              </span>
              <span class="grid size-5 shrink-0 place-items-center rounded-md border border-input group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary group-data-[state=checked]:text-primary-foreground">
                <CheckboxIndicator class="flex">
                  <Check class="size-3.5" aria-hidden="true" />
                </CheckboxIndicator>
              </span>
            </CheckboxRoot>
          </li>
        </ul>
        <p v-else class="text-sm text-muted-foreground">В этой группе пока нет прав.</p>
      </section>
    </div>
    <p v-else class="p-5 text-sm text-muted-foreground">Групп прав пока нет.</p>
  </Card>
</template>
