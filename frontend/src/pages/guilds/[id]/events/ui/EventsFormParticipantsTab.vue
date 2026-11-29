<script setup lang="ts">
import { computed, ref } from 'vue';
import { FileUp, Search, X } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import {
  Button,
  Input,
  Label,
} from '@/shared/ui';
import Avatar from '@/shared/ui/avatar/Avatar.vue';
import { cn } from '@/shared/lib/utils';
import { rosterMembersNamed } from '../attendance';
import type { GuildRosterMember } from '@/shared/api/guildsApi';
import type { EventsFormParticipant } from '../events-form-types';
import {
  calculateEventParticipantDkpPoints,
  parseDkpBasePointsInput,
} from '@/shared/lib/calculateEventParticipantDkpPoints';
import { DKP_COEFFICIENT_MAX } from '@/shared/lib/dkpValidation';

const props = defineProps<{
  guildId: number;
  dkpEnabled: boolean;
  distributeDkpToParticipants: boolean;
  dkpBasePoints: string;
  guildParticipants: EventsFormParticipant[];
  externalNickname: string;
  roster: GuildRosterMember[];
  loadingRoster: boolean;
  importParticipantsLoading: boolean;
  importParticipantsError: string;
  rosterError: string;
  externalParticipants: EventsFormParticipant[];
  isMemberSelected: (member: GuildRosterMember) => boolean;
}>();

const emit = defineEmits<{
  (e: 'retryRoster'): void;
  (e: 'update:externalNickname', value: string): void;
  (e: 'addExternalParticipant'): void;
  (e: 'linkExternal', participant: EventsFormParticipant, member: GuildRosterMember): void;
  (e: 'participantsXlsxChange', event: Event): void;
  (e: 'removeParticipant', participant: EventsFormParticipant): void;
  (e: 'toggleGuildParticipant', characterId: number): void;
}>();

const participantsXlsxInputRef = ref<HTMLInputElement | null>(null);
const rosterSearch = ref('');

const AVATAR_TONES = [
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200',
  'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-200',
  'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200',
] as const;

function openParticipantsXlsxPicker() {
  participantsXlsxInputRef.value?.click();
}

function avatarFallback(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}

function avatarToneClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length] ?? AVATAR_TONES[0];
}

function memberSubtitle(member: GuildRosterMember): string | null {
  if (member.guild_role?.name) {
    return member.guild_role.name;
  }
  const firstClass = member.game_classes?.[0];
  if (firstClass) {
    return (firstClass.name_ru ?? firstClass.name).trim() || null;
  }
  return null;
}

function findRosterMember(characterId: number | null | undefined): GuildRosterMember | undefined {
  if (characterId == null) return undefined;
  return props.roster.find((m) => m.character_id === characterId);
}

const filteredRosterForAdd = computed(() => {
  const q = rosterSearch.value.trim().toLowerCase();
  return props.roster.filter((member) => {
    if (props.isMemberSelected(member)) return false;
    if (!q) return true;
    return member.name.trim().toLowerCase().includes(q);
  });
});

const confirmedParticipantRows = computed(() => {
  const guildRows = props.guildParticipants.map((participant) => {
    const member = findRosterMember(participant.character_id);
    return {
      participant,
      name: member?.name ?? participant.character_name ?? `Персонаж #${participant.character_id}`,
      subtitle: member ? memberSubtitle(member) : null,
      avatarUrl: member?.avatar_url ?? null,
      isShadow: member?.is_shadow ?? false,
      isExternal: false,
      characterId: participant.character_id ?? null,
      isGuildMember: member != null,
    };
  });

  const externalRows = props.externalParticipants.map((participant) => ({
    participant,
    name: participant.external_name ?? '',
    subtitle: 'Сторонний участник',
    avatarUrl: null as string | null,
    isShadow: false,
    isExternal: true,
    characterId: null,
    isGuildMember: false,
  }));

  return [...guildRows, ...externalRows];
});

function parseOverrideValue(value: string | number): number | null {
  const raw = String(value).trim();
  if (!raw) return null;
  return Number(raw);
}

function parseCoefficientValue(value: string | number): number | undefined {
  const raw = String(value).trim();
  if (!raw) return undefined;
  return Number(raw);
}

const eventDkpBasePoints = computed(() => parseDkpBasePointsInput(props.dkpBasePoints));

function previewParticipantDkpPoints(participant: EventsFormParticipant): number | null {
  return calculateEventParticipantDkpPoints(eventDkpBasePoints.value, participant, {
    distributeTotal: props.distributeDkpToParticipants,
    guildParticipants: props.guildParticipants,
  });
}

function formatDkpPreview(points: number | null): string {
  if (points == null) return '—';
  return String(points);
}
</script>

<template>
  <div class="space-y-6">
    <section class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Добавить участников</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          :disabled="importParticipantsLoading || loadingRoster || !!rosterError"
          @click="openParticipantsXlsxPicker"
        >
          <FileUp aria-hidden="true" />
          {{ importParticipantsLoading ? 'Читаем…' : 'Загрузить из Excel' }}
        </Button>
        <input
          ref="participantsXlsxInputRef"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          class="hidden"
          @change="emit('participantsXlsxChange', $event)"
        >
      </div>
      <div class="space-y-2 rounded-xl bg-muted/35 p-3 sm:p-4">
        <Label for="external-nick">Ник участника</Label>
        <div class="flex gap-2">
          <Input
            id="external-nick"
            :model-value="externalNickname"
            maxlength="255"
            placeholder="Введите ник"
            :disabled="loadingRoster || !!rosterError"
            class="min-w-0"
            @update:model-value="emit('update:externalNickname', $event)"
            @keydown.enter.prevent="emit('addExternalParticipant')"
          />
          <Button
            type="button"
            variant="outline"
            :disabled="!externalNickname.trim() || loadingRoster || !!rosterError"
            @click="emit('addExternalParticipant')"
          >
            Добавить
          </Button>
        </div>
        <p class="text-xs leading-relaxed text-muted-foreground">
          Для импорта поместите ники в первый столбец Excel. Ники, которых нет в составе гильдии, добавятся как сторонние участники.
        </p>
      </div>
      <p v-if="importParticipantsError" role="alert" class="text-sm text-destructive">{{ importParticipantsError }}</p>
      <div v-if="rosterError" role="alert" class="flex flex-wrap items-center gap-2 text-sm">
        {{ rosterError }}
        <Button type="button" variant="outline" size="sm" @click="emit('retryRoster')">Повторить</Button>
      </div>
    </section>

    <section class="space-y-3">
      <h3 class="font-semibold">Приняли участие</h3>
      <p v-if="!confirmedParticipantRows.length" class="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
        Пока никто не добавлен.
      </p>
      <ul v-else class="space-y-2">
        <li
          v-for="row in confirmedParticipantRows"
          :key="row.isExternal ? `ext-${row.name}` : `char-${row.participant.character_id}`"
          :class="cn(
            'flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3',
            row.isExternal && 'border-amber-500/40 bg-amber-500/5',
          )"
        >
          <Avatar
            v-if="row.avatarUrl"
            :src="row.avatarUrl"
            :alt="row.name"
            :fallback="avatarFallback(row.name)"
            class="h-10 w-10 rounded-full"
          />
          <div
            v-else
            :class="cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
              avatarToneClass(row.name),
            )"
            aria-hidden="true"
          >
            {{ avatarFallback(row.name) }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">
              <RouterLink
                v-if="row.isGuildMember && row.characterId"
                :to="{
                  name: 'guild-roster-member',
                  params: { id: String(guildId), characterId: String(row.characterId) },
                }"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary underline-offset-4 hover:underline"
              >
                {{ row.name }}
              </RouterLink>
              <template v-else>{{ row.name }}</template>
              <span v-if="row.isShadow" class="ml-2 text-xs text-muted-foreground">Без аккаунта</span>
            </p>
            <div v-if="row.isExternal" class="flex flex-wrap gap-1">
              <Button
                v-for="candidate in rosterMembersNamed(roster, row.name)"
                :key="candidate.character_id"
                variant="outline"
                size="sm"
                type="button"
                :disabled="isMemberSelected(candidate)"
                @click="emit('linkExternal', row.participant, candidate)"
              >
                {{ isMemberSelected(candidate) ? 'Уже отмечен' : 'Связать с карточкой' }} · {{ candidate.name }} · ID {{ candidate.member_id }}
              </Button>
            </div>
            <p v-if="row.subtitle" class="truncate text-xs text-muted-foreground">
              {{ row.subtitle }}
            </p>
          </div>
          <div
            v-if="dkpEnabled && !row.isExternal"
            class="order-last grid w-full grid-cols-[1fr_1fr_auto] items-end gap-2 border-t pt-3 sm:order-none sm:w-auto sm:border-0 sm:pt-0"
          >
            <div class="grid min-w-0 gap-1">
              <Label
                :for="`dkp-coef-${row.participant.character_id ?? row.name}`"
                class="text-xs text-muted-foreground"
              >
                Коэффициент
              </Label>
              <Input
                :id="`dkp-coef-${row.participant.character_id ?? row.name}`"
                :model-value="String(row.participant.dkp_coefficient ?? '')"
                type="number"
                min="0"
                :max="String(DKP_COEFFICIENT_MAX)"
                step="any"
                title="Коэффициент"
                class="h-8 min-w-0 px-2 text-sm tabular-nums sm:w-20"
                @update:model-value="
                  row.participant.dkp_coefficient = parseCoefficientValue($event)
                "
              />
            </div>
            <div class="grid min-w-0 gap-1">
              <Label
                :for="`dkp-override-${row.participant.character_id ?? row.name}`"
                class="text-xs text-muted-foreground"
              >
                Коррекция
              </Label>
              <Input
                :id="`dkp-override-${row.participant.character_id ?? row.name}`"
                :model-value="String(row.participant.dkp_points_override ?? '')"
                type="number"
                min="0"
                step="1"
                max="1000000000"
                class="h-8 min-w-0 px-2 text-sm tabular-nums sm:w-20"
                placeholder="—"
                @update:model-value="
                  row.participant.dkp_points_override = parseOverrideValue($event)
                "
              />
            </div>
            <span
              class="pb-2 text-sm tabular-nums"
              :class="
                previewParticipantDkpPoints(row.participant) != null
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground'
              "
              :title="
                row.participant.dkp_points_override != null
                  ? 'Итог по коррекции'
                  : eventDkpBasePoints == null
                    ? distributeDkpToParticipants
                      ? 'Укажите общее количество ДКП события на вкладке «Информация»'
                      : 'Укажите очки ДКП за посещение на вкладке «Информация»'
                    : distributeDkpToParticipants
                      ? 'Доля от общего пула × коэффициент'
                      : 'База × коэффициент'
              "
            >
              {{ formatDkpPreview(previewParticipantDkpPoints(row.participant)) }} ДКП
            </span>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="size-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
            :aria-label="`Удалить ${row.name}`"
            @click="emit('removeParticipant', row.participant)"
          >
            <X aria-hidden="true" />
          </Button>
        </li>
      </ul>
    </section>

    <section class="space-y-3 border-t pt-6">
      <h3 class="font-semibold">Состав гильдии</h3>

      <div class="relative">
        <Input
          v-model="rosterSearch"
          type="search"
          aria-label="Поиск по составу гильдии"
          placeholder="Поиск по нику"
          class="pr-9"
          :disabled="loadingRoster"
        />
        <Search class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      </div>

      <p v-if="loadingRoster" class="text-sm text-muted-foreground">
        Загрузка состава...
      </p>
      <p v-else-if="!roster.length && !rosterError" class="text-sm text-muted-foreground">
        Нет данных о составе.
      </p>
      <template v-else>
        <ul
          class="max-h-[280px] space-y-1 overflow-y-auto rounded-lg border p-1"
          role="list"
        >
          <li
            v-for="member in filteredRosterForAdd"
            :key="member.character_id"
            class="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/50"
          >
            <Avatar
              :src="member.avatar_url ?? undefined"
              :alt="member.name"
              :fallback="avatarFallback(member.name)"
              class="h-9 w-9 rounded-full bg-muted"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ member.name }}</p>
              <span v-if="member.is_shadow" class="text-xs text-muted-foreground">Без аккаунта</span>
              <p
                v-if="memberSubtitle(member)"
                class="truncate text-xs text-muted-foreground"
              >
                {{ memberSubtitle(member) }}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="shrink-0"
              :aria-label="`Добавить ${member.name}`"
              @click="emit('toggleGuildParticipant', member.character_id)"
            >
              Добавить
            </Button>
          </li>
          <li
            v-if="filteredRosterForAdd.length === 0"
            class="px-3 py-6 text-center text-sm text-muted-foreground"
          >
            {{
              rosterSearch.trim()
                ? 'Никого не найдено'
                : 'Все участники гильдии уже добавлены'
            }}
          </li>
        </ul>
        <p class="text-xs text-muted-foreground">
          Всего участников в гильдии: {{ roster.length }}
        </p>
      </template>
    </section>
  </div>
</template>
