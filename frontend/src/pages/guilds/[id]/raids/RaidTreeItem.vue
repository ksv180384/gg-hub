<script setup lang="ts">
import { ref, computed, shallowRef } from 'vue';
import { Sortable } from 'sortablejs-vue3';
import { ChevronDown, Crown, Ellipsis, FolderTree, GripVertical, Users } from '@lucide/vue';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Badge,
  Button,
  Card,
} from '@/shared/ui';
import type { RaidItem } from '@/shared/api/guildsApi';

const MAX_RAID_DEPTH = 5;

const props = defineProps<{
  raid: RaidItem;
  /** Глубина в дереве (0 = корень). */
  depth?: number;
  /** Сумма участников (своих + дочерних рейдов). */
  totalMembers?: number;
  /** Карта raidId -> totalMembers для дочерних рейдов. */
  raidTotalMembersMap?: Record<string, number>;
  canEdit: boolean;
  canDelete: boolean;
  myCharacterIds: number[];
  /** id выбранного рейда (для подсветки активного). */
  selectedRaidId?: number | null;
  /** Опции Sortable (sortablejs-vue3) для корня и вложенных списков. */
  sortableOptions?: Record<string, unknown>;
  /** Ключ для пересоздания вложенного Sortable после дропа (убирает дубликат). */
  sortableKey?: number;
}>();

const emit = defineEmits<{
  (e: 'add-child', parentId: number): void;
  (e: 'edit', raid: RaidItem): void;
  (e: 'delete', raid: RaidItem): void;
  (e: 'select', raid: RaidItem): void;
  (e: 'recruitment', raid: RaidItem, isRecruiting: boolean): void;
  (e: 'applications', raid: RaidItem): void;
  (e: 'apply', raid: RaidItem): void;
  (e: 'sort-start'): void;
  (e: 'sort-end', evt: { item: HTMLElement; to: HTMLElement }): void;
}>();

const expanded = ref(true);
const hasChildren = computed(() => (props.raid.children?.length ?? 0) > 0);
/** Стабильный пустой массив для Sortable, когда у рейда ещё нет детей (чтобы не менять ссылку каждый рендер). */
const emptyChildren = shallowRef<RaidItem[]>([]);
const childrenList = computed(() => props.raid.children ?? emptyChildren.value);
const isSelected = computed(() => props.selectedRaidId != null && props.raid.id === props.selectedRaidId);
/** Рейд с участниками не может иметь дочерних; макс. вложенность 5 уровней. */
const canAddChild = computed(() => {
  const d = props.depth ?? 0;
  return props.canEdit && ((props.raid.members_count ?? 0) === 0) && d < MAX_RAID_DEPTH - 1;
});
const canManageRecruitment = computed(
  () => props.canEdit || (
    props.raid.leader_character_id != null && props.myCharacterIds.includes(props.raid.leader_character_id)
  )
);
const myApplication = computed(() => props.raid.my_applications?.[0] ?? null);
const canApply = computed(() =>
  !myApplication.value || ['rejected', 'removed'].includes(myApplication.value.status)
);
const isReapplying = computed(() => ['rejected', 'removed'].includes(myApplication.value?.status ?? ''));

/** Корректное склонение слова «участник». */
const totalMembersTitle = computed(() => {
  const n = props.totalMembers ?? 0;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} участника`;
  return `${n} участников`;
});
</script>

<template>
  <li
    class="raid-tree-item relative min-w-0 list-none"
    :class="{ 'raid-branch': depth }"
    :data-raid-id="raid.id"
  >
    <Card
      class="relative grid gap-2 rounded-2xl p-3 shadow-none transition-colors sm:p-4"
      :class="{ 'border-foreground/40': isSelected }"
    >
      <div class="flex items-start gap-2">
        <span
          v-if="canEdit && !sortableOptions?.disabled"
          class="raid-drag-handle relative z-10 mt-0.5 flex h-8 cursor-grab items-center text-muted-foreground active:cursor-grabbing"
          title="Переместить рейд"
          aria-hidden="true"
        >
          <GripVertical class="size-4" />
        </span>
        <Button
          v-if="hasChildren"
          size="icon"
          variant="secondary"
          class="relative z-10 size-9 shrink-0 rounded-xl"
          :aria-label="(expanded ? 'Свернуть ' : 'Развернуть ') + raid.name"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          <ChevronDown :class="{ '-rotate-90': !expanded }" aria-hidden="true" />
        </Button>
        <span v-else class="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-muted-foreground">
          <Users class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1">
          <button
            type="button"
            aria-haspopup="dialog"
            :title="hasChildren ? 'Посмотреть участников подрейдов' : 'Открыть состав рейда'"
            class="raid-open text-left font-semibold tracking-tight wrap-anywhere hover:underline"
            @click="emit('select', raid)"
          >
            {{ raid.name }}
          </button>
          <p v-if="raid.description" class="mt-0.5 text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">{{ raid.description }}</p>
        </div>
        <DropdownMenu v-if="canEdit || canDelete || canManageRecruitment">
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="icon" class="relative z-10 shrink-0" :aria-label="'Действия — ' + raid.name">
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="reading-theme">
            <DropdownMenuItem @click="emit('select', raid)">
              {{ hasChildren ? 'Участники' : 'Открыть состав' }}
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canAddChild" @click="emit('add-child', raid.id)">
              Добавить подрейд
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canEdit" @click="emit('edit', raid)">
              Редактировать
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canManageRecruitment && !hasChildren"
              @click="emit('recruitment', raid, !raid.is_recruiting)"
            >
              {{ raid.is_recruiting ? 'Закрыть набор' : 'Открыть набор' }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canManageRecruitment && !hasChildren"
              @click="emit('applications', raid)"
            >
              Заявки
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canDelete"
              class="text-destructive focus:text-destructive"
              @click="emit('delete', raid)"
            >
              Удалить
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
        <div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <span class="inline-flex items-center gap-1.5">
            <Users class="size-3.5 shrink-0" aria-hidden="true" />
            {{ totalMembersTitle }}
          </span>
          <span v-if="hasChildren && raid.members_count">В самом рейде · {{ raid.members_count }}</span>
          <span v-if="hasChildren" class="inline-flex items-center gap-1.5">
            <FolderTree class="size-3.5 shrink-0" aria-hidden="true" />
            Подрейды · {{ childrenList.length }}
          </span>
          <span v-if="raid.leader" class="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
            <Crown class="size-3.5 shrink-0" aria-hidden="true" />
            Лидер · {{ raid.leader.name }}
          </span>
        </div>
        <div v-if="raid.is_recruiting || myApplication || (canManageRecruitment && raid.pending_applications_count)" class="flex flex-wrap items-center gap-2">
          <Badge v-if="raid.is_recruiting" variant="secondary" class="rounded-full font-medium">Набор открыт</Badge>
          <Badge v-if="myApplication?.status === 'pending'" variant="outline" class="rounded-full">Заявка подана</Badge>
          <span v-else-if="myApplication?.status === 'accepted'" class="text-xs text-muted-foreground">Заявка принята</span>
          <span v-else-if="isReapplying && !raid.is_recruiting" class="text-xs text-muted-foreground">
            {{ myApplication?.status === 'removed' ? 'Исключён из рейда' : 'Заявка отклонена' }}
          </span>
          <Button
            v-if="canManageRecruitment && !hasChildren && raid.pending_applications_count"
            variant="outline"
            size="sm"
            class="relative z-10"
            @click="emit('applications', raid)"
          >
            Заявки · {{ raid.pending_applications_count }}
          </Button>
          <Button
            v-if="raid.is_recruiting && myCharacterIds.length && canApply"
            size="sm"
            class="relative z-10"
            @click="emit('apply', raid)"
          >
            {{ isReapplying ? 'Подать снова' : 'Подать заявку' }}
          </Button>
        </div>
      </div>
    </Card>

    <Sortable
      v-if="(canAddChild || hasChildren) && expanded"
      :key="sortableKey ?? 0"
      :list="childrenList"
      item-key="id"
      tag="ul"
      class="raid-tree-children"
      :data-parent-id="String(raid.id)"
      :options="sortableOptions ?? {}"
      @start="emit('sort-start')"
      @end="(evt: { item: HTMLElement; to: HTMLElement }) => emit('sort-end', evt)"
    >
      <template #item="{ element }">
        <RaidTreeItem
          :raid="element"
          :depth="(depth ?? 0) + 1"
          :total-members="raidTotalMembersMap?.[String(element.id)] ?? 0"
          :raid-total-members-map="raidTotalMembersMap"
          :can-edit="canEdit"
          :can-delete="canDelete"
          :selected-raid-id="selectedRaidId"
          :sortable-options="sortableOptions"
          :my-character-ids="myCharacterIds"
          :sortable-key="sortableKey"
          @add-child="emit('add-child', $event)"
          @edit="emit('edit', $event)"
          @delete="emit('delete', $event)"
          @select="emit('select', $event)"
          @recruitment="(raid, isRecruiting) => emit('recruitment', raid, isRecruiting)"
          @applications="emit('applications', $event)"
          @apply="emit('apply', $event)"
          @sort-start="emit('sort-start')"
          @sort-end="emit('sort-end', $event)"
        />
      </template>
    </Sortable>
  </li>
</template>

<style scoped>
.raid-open::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 1rem;
}

.raid-open:focus-visible::after {
  outline: 2px solid var(--ring);
}

.raid-tree-children {
  --branch-gap: 0.5rem;
  --branch-arm: clamp(0.55rem, 1.25vw, 1.1rem);
  --branch-anchor: 1.75rem;
  --branch-radius: 0.4rem;
  --branch-color: color-mix(in srgb, var(--muted-foreground) 45%, var(--background));
  display: grid;
  gap: var(--branch-gap);
  margin-inline-start: clamp(1rem, 1.6vw, 1.375rem);
  padding-inline-start: var(--branch-arm);
}

.raid-tree-children:not(:empty) {
  margin-block-start: var(--branch-gap);
}

.raid-branch::before,
.raid-branch:not(:last-child)::after {
  content: '';
  position: absolute;
  inset-inline-start: calc(-1 * var(--branch-arm));
  border-inline-start: 1px solid var(--branch-color);
  pointer-events: none;
}

.raid-branch::before {
  inset-block-start: calc(-1 * var(--branch-gap));
  width: var(--branch-arm);
  height: calc(var(--branch-anchor) + var(--branch-gap));
  border-block-end: 1px solid var(--branch-color);
  border-end-start-radius: var(--branch-radius);
}

.raid-branch:not(:last-child)::after {
  inset-block: calc(var(--branch-anchor) - var(--branch-radius)) 0;
}
</style>
