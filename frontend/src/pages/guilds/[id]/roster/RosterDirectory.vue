<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Download, Search, SlidersHorizontal } from '@lucide/vue';
import type { GameClassCatalogItem } from '@/shared/api/gamesApi';
import type { Guild, GuildRosterMember, GuildRosterRoleSummary } from '@/shared/api/guildsApi';
import { isRosterCommonTag, rosterTagDisplayRows } from '@/shared/lib/rosterTagDisplay';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Badge, Button, Card, Input, Label, MultiSelect, Select, type MultiSelectOption } from '@/shared/ui';
import RosterMemberRow from './RosterMemberRow.vue';

const props = defineProps<{
  guild: Guild;
  members: GuildRosterMember[];
  roles: GuildRosterRoleSummary[];
  classes: GameClassCatalogItem[];
  maxClasses: number;
}>();

const filtersOpen = ref(false);
const name = ref('');
const account = ref('all');
const allRoles = '__all__';
const role = ref(allRoles);
const classIds = ref<(string | number)[]>([]);
const tagIds = ref<(string | number)[]>([]);
const exporting = ref(false);
const exportError = ref('');
const accounts = [
  { value: 'all', label: 'Все участники' },
  { value: 'shadow', label: 'Без аккаунта' },
  { value: 'owned', label: 'С аккаунтом' },
];

const roleOptions = computed(() => {
  const roles = props.roles.length ? props.roles : props.members.map(member => member.guild_role);
  const unique = new Map<string, string>();
  for (const item of roles) {
    if (item?.slug) unique.set(item.slug, item.name);
  }
  return [
    { value: allRoles, label: 'Все роли' },
    ...Array.from(unique, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'ru')),
  ];
});

const classOptions = computed(() => {
  const classes = props.classes.length ? props.classes : props.members.flatMap(member => member.game_classes ?? []);
  const unique = new Map<number, MultiSelectOption>();
  for (const item of classes) {
    unique.set(item.id, {
      value: item.id,
      label: item.name_ru?.trim() || item.name,
      imageUrl: storageImageUrl(item.image_thumb),
    });
  }
  return [...unique.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru'));
});

const tagOptions = computed(() => {
  const unique = new Map<number, MultiSelectOption & { order: number }>();
  for (const member of props.members) {
    for (const { source, tag } of rosterTagDisplayRows(member)) {
      const fromGuild = source === 'guild';
      if (unique.has(tag.id) || (!fromGuild && !isRosterCommonTag(tag))) continue;
      unique.set(tag.id, {
        value: tag.id,
        label: tag.name,
        order: fromGuild ? 1 : 0,
        badgeClass: fromGuild ? 'text-violet-700 dark:text-violet-300' : 'text-blue-700 dark:text-blue-300',
      });
    }
  }
  return [...unique.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'ru'));
});

watch(roleOptions, options => {
  if (!options.some(option => option.value === role.value)) role.value = allRoles;
});
watch([classOptions, () => props.maxClasses], ([options, limit]) => {
  const valid = new Set(options.map(option => option.value));
  classIds.value = classIds.value.filter(id => valid.has(id)).slice(0, limit);
});
watch(tagOptions, options => {
  const valid = new Set(options.map(option => option.value));
  tagIds.value = tagIds.value.filter(id => valid.has(id));
});

const extraCount = computed(() => [
  account.value !== 'all', role.value !== allRoles, classIds.value.length > 0, tagIds.value.length > 0,
].filter(Boolean).length);
const hasFilters = computed(() => !!(name.value.trim() || extraCount.value));
const visibleMembers = computed(() => {
  const query = name.value.trim().toLowerCase();
  return props.members.filter(member => {
    if (query && !member.name.toLowerCase().includes(query)) return false;
    if (account.value !== 'all' && Boolean(member.is_shadow) !== (account.value === 'shadow')) return false;
    if (role.value !== allRoles && member.guild_role?.slug !== role.value) return false;
    if (!classIds.value.every(id => member.game_classes?.some(item => item.id === Number(id)))) return false;
    return tagIds.value.every(id =>
      member.tags.some(tag => tag.id === Number(id)) || member.personal_tags?.some(tag => tag.id === Number(id)),
    );
  });
});

function reset() {
  name.value = '';
  account.value = 'all';
  role.value = allRoles;
  classIds.value = [];
  tagIds.value = [];
}

async function exportRoster() {
  if (exporting.value || !visibleMembers.value.length) return;
  const members = visibleMembers.value;
  exporting.value = true;
  exportError.value = '';
  try {
    const { exportGuildRosterToXlsx } = await import('@/shared/lib/guildRosterXlsx');
    await exportGuildRosterToXlsx({ guildName: props.guild.name, members });
  } catch {
    exportError.value = 'Не удалось выгрузить состав. Попробуйте ещё раз.';
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <div class="grid min-w-0 gap-4">
    <Card class="grid min-w-0 gap-4 rounded-2xl p-3 shadow-none sm:p-4">
      <div role="search" aria-label="Поиск по составу" class="flex min-w-0 items-center gap-2">
        <div class="relative min-w-0 flex-1">
          <Label for="roster-name" class="sr-only">Поиск по нику</Label>
          <Search class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="roster-name"
            v-model="name"
            type="search"
            placeholder="Поиск по нику"
            class="h-11 rounded-lg pl-10"
          />
        </div>
        <Button
          variant="outline"
          class="h-11 shrink-0 rounded-lg px-3"
          :aria-expanded="filtersOpen"
          aria-controls="roster-filters"
          @click="filtersOpen = !filtersOpen"
        >
          <SlidersHorizontal aria-hidden="true" />
          Фильтры
          <Badge v-if="extraCount" variant="secondary" class="rounded-full px-1.5 tabular-nums">{{ extraCount }}</Badge>
        </Button>
      </div>
      <div v-show="filtersOpen" id="roster-filters" class="roster-filters border-t pt-4">
        <div class="grid min-w-0 gap-1.5">
          <Label for="roster-role">Роль в гильдии</Label>
          <Select
            id="roster-role"
            v-model="role"
            :options="roleOptions"
            trigger-class="h-10 min-w-0 rounded-lg"
            content-class="reading-theme"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="roster-classes">Классы</Label>
          <MultiSelect
            v-model="classIds"
            trigger-id="roster-classes"
            :options="classOptions"
            :max-selected="maxClasses"
            placeholder="Все классы"
            search-placeholder="Поиск классов…"
            display-mode="badges"
            trigger-class="h-10 w-full min-w-0 rounded-lg"
            content-class="reading-theme"
            hide-actions
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="roster-tags">Теги</Label>
          <MultiSelect
            v-model="tagIds"
            trigger-id="roster-tags"
            :options="tagOptions"
            placeholder="Все теги"
            search-placeholder="Поиск тегов…"
            display-mode="badges"
            trigger-class="h-10 w-full min-w-0 rounded-lg"
            content-class="reading-theme"
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="roster-account">Аккаунт</Label>
          <Select
            id="roster-account"
            v-model="account"
            :options="accounts"
            trigger-class="h-10 min-w-0 rounded-lg"
            content-class="reading-theme"
          />
        </div>
      </div>
    </Card>

    <Card class="min-w-0 overflow-hidden rounded-2xl shadow-none">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-semibold tracking-tight">Участники</h2>
          <span role="status" class="text-sm text-muted-foreground tabular-nums">
            {{ hasFilters ? visibleMembers.length + ' из ' + members.length : members.length }}
          </span>
          <Button v-if="hasFilters" variant="link" size="sm" class="reading-link px-1" @click="reset">
            Сбросить фильтры
          </Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          class="h-9 rounded-lg"
          :disabled="exporting || !visibleMembers.length"
          @click="exportRoster"
        >
          <Download aria-hidden="true" />
          {{ exporting ? 'Выгружаем…' : 'Выгрузить в Excel' }}
        </Button>
      </div>
      <p v-if="exportError" role="alert" class="px-4 py-2 text-sm text-destructive">{{ exportError }}</p>
      <ul v-if="visibleMembers.length" aria-label="Участники гильдии" class="divide-y divide-border">
        <RosterMemberRow
          v-for="member in visibleMembers"
          :key="member.character_id"
          :guild-id="guild.id"
          :member="member"
        />
      </ul>
      <p v-else class="px-4 py-12 text-center text-sm text-muted-foreground">По заданным фильтрам никого не найдено.</p>
    </Card>
  </div>
</template>

<style scoped>
.roster-filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 1rem;
}
</style>
