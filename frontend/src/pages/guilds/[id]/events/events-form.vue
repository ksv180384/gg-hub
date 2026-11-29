<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Check, Plus } from '@lucide/vue';
import { fromDatetimeLocal, toDatetimeLocal } from '@/entities/guild-calendar';
import { Button, Spinner } from '@/shared/ui';
import { guildsApi, type Guild, type GuildRosterMember } from '@/shared/api/guildsApi';
import { eventHistoryApi, type EventHistoryItem, type CreateEventHistoryPayload } from '@/shared/api/eventHistoryApi';
import type { EventHistoryTitleDto } from '@/shared/api/eventHistoryTitlesApi';
import { parseParticipantNicknamesFromXlsxFile } from '@/shared/lib/eventHistoryParticipantsXlsxImport';
import { linkExternalAttendance, matchRosterNickname } from './attendance';
import { DKP_COEFFICIENT_MAX, isValidDkpCoefficient } from '@/shared/lib/dkpValidation';
import { useEventHistoryTitlesAdmin } from '@/features/guild-event-history-titles';
import { EventHistoryTitlesDialog } from '@/widgets/guild-event-history-titles';
import EventsFormTabsHeader from './ui/EventsFormTabsHeader.vue';
import EventsFormInformationTab from './ui/EventsFormInformationTab.vue';
import EventsFormParticipantsTab from './ui/EventsFormParticipantsTab.vue';
import EventsFormScreenshotsTab from './ui/EventsFormScreenshotsTab.vue';
import {
  type EventsFormParticipant,
  type EventsFormScreenshot,
  type EventsFormTabId,
} from './events-form-types';

const props = defineProps<{
  guild: Guild;
  event: EventHistoryItem | null;
}>();
const emit = defineEmits<{ done: [] }>();
const guildId = computed(() => props.guild.id);
const dkpEnabled = computed(() => props.guild.dkp_enabled ?? false);
const distributeDkpToParticipants = ref(props.event?.dkp?.distribute_to_participants ?? false);
const saving = ref(false);
const resolvingTitle = ref(false);
const saveError = ref('');
const attempted = ref(false);
const rosterError = ref('');
const roster = ref<GuildRosterMember[]>([]);
const loadingRoster = ref(false);
const importParticipantsLoading = ref(false);
const importParticipantsError = ref('');
const activeTab = ref<EventsFormTabId>('information');
const titlesAdmin = reactive(useEventHistoryTitlesAdmin({ dkpEnabled: () => dkpEnabled.value }));

const date = props.event ? props.event.occurred_at : new Date().toISOString();
const dateInput = date ? toDatetimeLocal(date) : '';
const form = ref({
  title: props.event?.title ?? '',
  description: props.event?.description ?? '',
  occurred_at: dateInput,
  dkp_base_points: String(props.event?.dkp?.base_points ?? ''),
  externalNickname: '',
  participants: (props.event?.participants ?? []).map((p): EventsFormParticipant => ({
    character_id: p.character_id,
    character_name: p.character?.name,
    external_name: p.character_id == null ? p.external_name : null,
    dkp_coefficient: p.dkp?.coefficient ?? 1,
    dkp_points_override: p.dkp?.points_override ?? null,
  })),
  screenshots: (props.event?.screenshots ?? []).map((shot): EventsFormScreenshot => ({
    url: shot.url,
    title: shot.title ?? '',
  })),
});

const guildParticipants = computed(() => form.value.participants.filter(p => p.character_id != null));
const externalParticipants = computed(() => form.value.participants.filter(p => p.character_id == null));

function isMemberSelected(member: GuildRosterMember): boolean {
  return form.value.participants.some((p) => p.character_id === member.character_id);
}

async function loadRoster() {
  rosterError.value = '';
  loadingRoster.value = true;
  try {
    roster.value = (await guildsApi.getGuildRoster(guildId.value)).members;
  } catch {
    rosterError.value = 'Не удалось загрузить состав гильдии.';
  } finally {
    loadingRoster.value = false;
  }
}

function participantDkpFromRoster(characterId: number): Pick<EventsFormParticipant, 'dkp_coefficient' | 'dkp_points_override'> {
  const member = roster.value.find((m) => m.character_id === characterId);
  return {
    dkp_coefficient: member?.dkp_coefficient ?? 1,
    dkp_points_override: null,
  };
}

function toggleGuildParticipant(characterId: number) {
  const idx = form.value.participants.findIndex((p) => p.character_id === characterId);
  if (idx !== -1) {
    form.value.participants.splice(idx, 1);
    return;
  }
  form.value.participants.push({
    character_id: characterId,
    ...participantDkpFromRoster(characterId),
  });
}

function addExternalParticipant() {
  const nick = form.value.externalNickname.trim();
  if (!nick) return;

  const { member, ambiguous } = matchRosterNickname(roster.value, nick);
  if (ambiguous) {
    importParticipantsError.value = 'В составе несколько участников с ником «' + nick + '». Выберите карточку вручную.';
    return;
  }
  importParticipantsError.value = '';
  const participant: EventsFormParticipant = member
    ? {
        character_id: member.character_id,
        external_name: null,
        dkp_coefficient: member.dkp_coefficient ?? 1,
        dkp_points_override: null,
      }
    : { character_id: null, external_name: nick, dkp_coefficient: 1, dkp_points_override: null };

  const key = participantKey(participant);
  if (form.value.participants.some((p) => participantKey(p) === key)) {
    form.value.externalNickname = '';
    return;
  }

  form.value.participants.push(participant);
  form.value.externalNickname = '';
}

function linkExternalParticipant(external: EventsFormParticipant, member: GuildRosterMember) {
  form.value.participants = linkExternalAttendance(form.value.participants, external, member);
}

function removeParticipant(p: EventsFormParticipant) {
  form.value.participants = form.value.participants.filter((x) => x !== p);
}

function participantKey(p: EventsFormParticipant): string {
  if (p.character_id != null) {
    return `c:${p.character_id}`;
  }
  return `e:${(p.external_name ?? '').toLowerCase()}`;
}

async function onParticipantsXlsxChange(ev: Event) {
  importParticipantsError.value = '';
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  importParticipantsLoading.value = true;
  importParticipantsError.value = '';
  try {
    const nicknames = await parseParticipantNicknamesFromXlsxFile(file);
    if (!nicknames.length) {
      importParticipantsError.value = 'В файле нет ников в первом столбце.';
      return;
    }
    const existing = new Set(form.value.participants.map(participantKey));
    let added = 0;
    const ambiguousNames = new Set<string>();
    for (const nick of nicknames) {
      const { member, ambiguous } = matchRosterNickname(roster.value, nick);
      if (ambiguous) {
        ambiguousNames.add(nick);
        continue;
      }
      const p: EventsFormParticipant = member
        ? {
            character_id: member.character_id,
            external_name: null,
            dkp_coefficient: member.dkp_coefficient ?? 1,
            dkp_points_override: null,
          }
        : { character_id: null, external_name: nick.trim(), dkp_coefficient: 1, dkp_points_override: null };
      const key = participantKey(p);
      if (existing.has(key)) continue;
      existing.add(key);
      form.value.participants.push(p);
      added += 1;
    }
    if (ambiguousNames.size) {
      importParticipantsError.value = 'Выберите одноимённых участников вручную: ' + [...ambiguousNames].join(', ') + '.';
    } else if (!added) {
      importParticipantsError.value = 'Все строки из файла уже есть в списке.';
    }
  } catch (e: unknown) {
    importParticipantsError.value =
      e instanceof Error ? e.message : 'Не удалось прочитать Excel-файл.';
  } finally {
    importParticipantsLoading.value = false;
  }
}

function applyTitleSuggestion(suggestion: EventHistoryTitleDto) {
  form.value.title = suggestion.name;
  distributeDkpToParticipants.value = suggestion.distribute_dkp_to_participants ?? false;
  if (dkpEnabled.value) {
    form.value.dkp_base_points = distributeDkpToParticipants.value ? '' : String(suggestion.dkp_base_points ?? '');
  }
}

async function saveEventType() {
  const previousName = titlesAdmin.titles.find(type => type.id === titlesAdmin.editingId)?.name;
  const updated = await titlesAdmin.saveEdit();
  if (updated && previousName === form.value.title.trim()) {
    form.value.title = updated.name;
  }
}

function validPoints(points: number) {
  return Number.isInteger(points) && points >= 0 && points <= 1_000_000_000;
}

const validation = computed<{ tab: EventsFormTabId; message: string } | null>(() => {
  if (!form.value.title.trim()) {
    return { tab: 'information', message: 'Введите название события.' };
  }
  if (!dkpEnabled.value) return null;
  if (!validPoints(Number(form.value.dkp_base_points))) {
    return { tab: 'information', message: 'Введите целое количество ДКП от 0 до 1 000 000 000.' };
  }
  for (const participant of guildParticipants.value) {
    if (participant.dkp_points_override != null && !validPoints(participant.dkp_points_override)) {
      return { tab: 'participants', message: 'Коррекция должна быть целым числом от 0 до 1 000 000 000.' };
    }
    if (!isValidDkpCoefficient(participant.dkp_coefficient ?? 1)) {
      return { tab: 'participants', message: `Коэффициент ДКП должен быть от 0 до ${DKP_COEFFICIENT_MAX}.` };
    }
  }
  return null;
});
const error = computed(() => (attempted.value && validation.value?.message) || saveError.value);

async function submit() {
  if (saving.value || importParticipantsLoading.value || resolvingTitle.value) return;
  attempted.value = true;
  saveError.value = '';
  if (validation.value) {
    activeTab.value = validation.value.tab;
    return;
  }

  const payloadBase: CreateEventHistoryPayload = {
    title: form.value.title.trim(),
    description: form.value.description.trim() || null,
    occurred_at: props.event && dateInput === form.value.occurred_at
      ? props.event.occurred_at
      : fromDatetimeLocal(form.value.occurred_at) || null,
    participants: form.value.participants.map((p) => {
      const base = {
        character_id: p.character_id ?? null,
        external_name: p.external_name ?? null,
      };
      if (!dkpEnabled.value) {
        return base;
      }
      return {
        ...base,
        dkp_coefficient: p.dkp_coefficient ?? 1,
        dkp_points_override: p.dkp_points_override ?? null,
      };
    }),
    screenshots: form.value.screenshots
      .map((s, index) => ({
        url: s.url?.trim(),
        file: s.file,
        title: s.title.trim() || null,
        sort_order: index,
      }))
      .filter((s) => s.file || (s.url?.length ?? 0) > 0),
  };

  if (dkpEnabled.value) {
    payloadBase.distribute_dkp_to_participants = distributeDkpToParticipants.value;
    if (form.value.dkp_base_points !== '' || props.event) {
      payloadBase.dkp_base_points = form.value.dkp_base_points === '' ? null : Number(form.value.dkp_base_points);
    }
  }

  saving.value = true;
  try {
    if (props.event) {
      await eventHistoryApi.update(guildId.value, props.event.id, payloadBase);
    } else {
      await eventHistoryApi.create(guildId.value, payloadBase);
    }
    emit('done');
  } catch (e: unknown) {
    saveError.value = e instanceof Error ? e.message : 'Ошибка сохранения.';
  } finally {
    saving.value = false;
  }
}

onMounted(loadRoster);
</script>

<template>
  <form class="min-w-0" novalidate @submit.prevent="submit">
    <EventsFormTabsHeader
      v-model:active-tab="activeTab"
      :participants="form.participants.length"
      :screenshots="form.screenshots.length"
    >
      <template #information>
        <EventsFormInformationTab
          v-model:title="form.title"
          v-model:occurred-at="form.occurred_at"
          v-model:description="form.description"
          v-model:dkp-base-points="form.dkp_base_points"
          :dkp-enabled="dkpEnabled"
          :distribute-dkp-to-participants="distributeDkpToParticipants"
          @resolving-title="resolvingTitle = $event"
          @update-distribution="distributeDkpToParticipants = $event"
          @apply-title-suggestion="applyTitleSuggestion"
          @open-event-types="titlesAdmin.openModal()"
        />
      </template>
      <template #participants>
        <EventsFormParticipantsTab
          v-model:external-nickname="form.externalNickname"
          :guild-id="guildId"
          :dkp-enabled="dkpEnabled"
          :distribute-dkp-to-participants="distributeDkpToParticipants"
          :dkp-base-points="form.dkp_base_points"
          :guild-participants="guildParticipants"
          :roster="roster"
          :loading-roster="loadingRoster"
          :roster-error="rosterError"
          :import-participants-loading="importParticipantsLoading"
          :import-participants-error="importParticipantsError"
          :external-participants="externalParticipants"
          :is-member-selected="isMemberSelected"
          @retry-roster="loadRoster"
          @add-external-participant="addExternalParticipant"
          @link-external="linkExternalParticipant"
          @participants-xlsx-change="onParticipantsXlsxChange"
          @remove-participant="removeParticipant"
          @toggle-guild-participant="toggleGuildParticipant"
        />
      </template>
      <template #screenshots>
        <EventsFormScreenshotsTab
          v-model:screenshots="form.screenshots"
          :active="activeTab === 'screenshots'"
        />
      </template>
      <template #footer>
        <footer class="space-y-3 rounded-b-2xl border-t bg-muted/20 p-4 sm:px-6">
          <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" :disabled="saving" @click="emit('done')">
              Отмена
            </Button>
            <Button type="submit" :disabled="saving || importParticipantsLoading || resolvingTitle">
              <Spinner v-if="saving" />
              <Check v-else-if="event" aria-hidden="true" />
              <Plus v-else aria-hidden="true" />
              {{ saving ? 'Сохранение…' : event ? 'Сохранить изменения' : 'Создать' }}
            </Button>
          </div>
        </footer>
      </template>
    </EventsFormTabsHeader>
  </form>

  <EventHistoryTitlesDialog
    v-model:open="titlesAdmin.open"
    v-model:form="titlesAdmin.form"
    v-model:edit-form="titlesAdmin.editForm"
    :loading="titlesAdmin.loading"
    :list-error="titlesAdmin.listError"
    :form-error="titlesAdmin.formError"
    :saving="titlesAdmin.saving"
    :deleting-id="titlesAdmin.deletingId"
    :sorted-titles="titlesAdmin.sortedTitles"
    :editing-id="titlesAdmin.editingId"
    :create-form-open="titlesAdmin.createFormOpen"
    :dkp-enabled="dkpEnabled"
    @retry="titlesAdmin.loadTitles"
    @open-create="titlesAdmin.openCreateForm()"
    @cancel-create="titlesAdmin.cancelCreateForm()"
    @create="titlesAdmin.createTitle()"
    @start-edit="titlesAdmin.startEdit"
    @save-edit="saveEventType"
    @cancel-edit="titlesAdmin.resetEditForm()"
    @delete="titlesAdmin.deleteTitle"
  />
</template>
