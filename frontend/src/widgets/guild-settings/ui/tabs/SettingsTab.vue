<script setup lang="ts">
import { Info, X } from '@lucide/vue';
import { Badge, Button, Card, Input, Label, Select, Tooltip } from '@/shared/ui';
import TagAddCombobox from '@/shared/ui/tag-add-combobox/TagAddCombobox.vue';
import type { Tag } from '@/shared/api/tagsApi';
import type { GuildRosterMember } from '@/shared/api/guildsApi';

const DKP_SYSTEM_HELP = `Система очков за активность в событиях гильдии. Участники копят баланс; очки можно учитывать при выдаче предметов из хранилища.

Режимы в «Видах событий»:
• Фиксированные очки за посещение — каждый участник гильдии получает базу × свой коэффициент.
• Распределение по участникам — задаётся общий пул события; он делится между участниками пропорционально коэффициентам.

На событии для участника можно указать коэффициент и коррекцию (фиксированное число очков). В карточке участника состава задаётся коэффициент по умолчанию при добавлении в событие.`;

defineProps<{
  // owner/rights
  canEditGuildData: boolean;
  canEditGuildTags: boolean;
  canOpenGuildTagPicker: boolean;
  canCreateGuildTag: boolean;
  canDeleteGuildTag: (tag: Tag) => boolean;

  // leader change
  canChangeGuildLeader: boolean;
  leaderRosterMembers: GuildRosterMember[];
  selectedLeaderCharacterId: string;

  // form values
  name: string;
  selectedLocalizationId: string;
  selectedServerId: string;
  dkpEnabled: boolean;
  canChangeLocalizationServer: boolean;
  availableLocalizations: { id: number; name: string }[];
  servers: { id: number; name: string }[];

  // tags
  allTags: Tag[];
  selectedTagIds: number[];
  guildId: number;

  // misc
  saving: boolean;
  saved: boolean;
  fieldErrors: Record<string, string>;
  localizationServerInfo: string;
}>();

const emit = defineEmits<{
  (e: 'update:name', value: string): void;
  (e: 'update:selectedLocalizationId', value: string): void;
  (e: 'update:selectedServerId', value: string): void;
  (e: 'update:dkpEnabled', value: boolean): void;
  (e: 'update:selectedLeaderCharacterId', value: string): void;
  (e: 'save'): void;
  (e: 'toggleTag', tagId: number): void;
  (e: 'update:allTags', value: Tag[]): void;
  (e: 'update:selectedTagIds', value: number[]): void;
  (e: 'deleteTag', tag: Tag): void;
}>();

function selectOptions(items: { id: number; name: string }[]) {
  return items.map(item => ({ value: String(item.id), label: item.name }));
}

function selectedTags(allTags: Tag[], selectedIds: number[]) {
  return allTags.filter((t) => selectedIds.includes(t.id));
}
</script>

<template>
  <Card class="@container rounded-2xl shadow-none">
    <form aria-label="Основные настройки" class="divide-y" @submit.prevent="emit('save')">
      <section class="grid gap-5 p-5 sm:p-6">
        <h2 class="text-lg font-semibold">Основные сведения</h2>
        <div class="grid gap-2">
          <Label for="settings-name">Название гильдии</Label>
          <Input
            id="settings-name"
            class="h-11 rounded-lg"
            :model-value="name"
            :disabled="saving || !canEditGuildData"
            maxlength="255"
            required
            :aria-invalid="!!fieldErrors.name"
            @update:model-value="emit('update:name', $event)"
          />
          <p v-if="fieldErrors.name" role="alert" class="text-sm text-destructive">{{ fieldErrors.name }}</p>
        </div>
        <div class="grid gap-4 @min-[30rem]:grid-cols-2">
          <div class="grid content-start gap-2">
            <Label for="settings-localization">Локализация</Label>
            <Select
              id="settings-localization"
              :model-value="selectedLocalizationId"
              :options="selectOptions(availableLocalizations)"
              placeholder="Выберите локализацию"
              :disabled="saving || !canEditGuildData || !canChangeLocalizationServer || !availableLocalizations.length"
              trigger-class="h-11 w-full rounded-lg"
              content-class="reading-theme"
              @update:model-value="emit('update:selectedLocalizationId', $event)"
            />
            <p v-if="fieldErrors.localization_id" role="alert" class="text-sm text-destructive">
              {{ fieldErrors.localization_id }}
            </p>
          </div>
          <div class="grid content-start gap-2">
            <Label for="settings-server">Сервер</Label>
            <Select
              id="settings-server"
              :model-value="selectedServerId"
              :options="selectOptions(servers)"
              placeholder="Выберите сервер"
              :disabled="saving || !canEditGuildData || !canChangeLocalizationServer || !servers.length"
              trigger-class="h-11 w-full rounded-lg"
              content-class="reading-theme"
              @update:model-value="emit('update:selectedServerId', $event)"
            />
            <p v-if="fieldErrors.server_id" role="alert" class="text-sm text-destructive">{{ fieldErrors.server_id }}</p>
          </div>
        </div>
        <p class="text-sm leading-relaxed text-muted-foreground">{{ localizationServerInfo }}</p>
        <div v-if="canChangeGuildLeader && leaderRosterMembers.length" class="grid gap-2">
          <Label for="settings-leader">Лидер гильдии</Label>
          <Select
            id="settings-leader"
            :model-value="selectedLeaderCharacterId"
            :options="leaderRosterMembers.map(member => ({ value: String(member.character_id), label: member.name }))"
            :disabled="saving"
            placeholder="Выберите участника"
            trigger-class="h-11 w-full rounded-lg"
            content-class="reading-theme"
            @update:model-value="emit('update:selectedLeaderCharacterId', $event)"
          />
          <p v-if="fieldErrors.leader_character_id" role="alert" class="text-sm text-destructive">
            {{ fieldErrors.leader_character_id }}
          </p>
        </div>
      </section>

      <section class="grid gap-3 p-5 sm:p-6">
        <h2 class="text-lg font-semibold">Теги гильдии</h2>
        <div v-if="selectedTagIds.length" class="flex flex-wrap gap-2">
          <Badge v-for="tag in selectedTags(allTags, selectedTagIds)" :key="tag.id" variant="outline" class="gap-1 rounded-full">
            {{ tag.name }}
            <button
              v-if="canEditGuildTags"
              type="button"
              class="rounded-full p-1 text-muted-foreground hover:text-foreground focus-visible:outline-ring"
              :aria-label="`Убрать тег «${tag.name}»`"
              :disabled="saving"
              @click="emit('toggleTag', tag.id)"
            >
              <X class="size-3" aria-hidden="true" />
            </button>
          </Badge>
        </div>
        <TagAddCombobox
          v-if="canOpenGuildTagPicker"
          :all-tags="allTags"
          :selected-tag-ids="selectedTagIds"
          input-id="settings-tag-select"
          content-class="reading-theme"
          :disabled="saving"
          :allow-create-tag="canCreateGuildTag"
          :tag-create-guild-id="guildId"
          :can-delete-tag="canDeleteGuildTag"
          @update:all-tags="emit('update:allTags', $event)"
          @update:selected-tag-ids="emit('update:selectedTagIds', $event)"
          @delete-tag="emit('deleteTag', $event)"
        />
        <p v-else-if="!selectedTagIds.length" class="text-sm text-muted-foreground">Теги не выбраны.</p>
        <p v-if="fieldErrors.tag_ids" role="alert" class="text-sm text-destructive">{{ fieldErrors.tag_ids }}</p>
      </section>

      <section class="grid gap-3 p-5 sm:p-6">
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-semibold">Система ДКП</h2>
          <Tooltip :content="DKP_SYSTEM_HELP" side="top" class="reading-theme max-w-sm whitespace-pre-line">
            <button type="button" aria-label="Как работает система ДКП" class="rounded-full p-1 text-muted-foreground">
              <Info class="size-4" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
        <Label for="settings-dkp" class="flex items-start gap-3 font-normal leading-5">
          <input
            id="settings-dkp"
            type="checkbox"
            class="mt-0.5 size-4 shrink-0 accent-primary"
            :checked="dkpEnabled"
            :disabled="saving || !canEditGuildData"
            @change="emit('update:dkpEnabled', ($event.target as HTMLInputElement).checked)"
          >
          Начислять и показывать очки за участие в событиях гильдии
        </Label>
        <p v-if="fieldErrors.dkp_enabled" role="alert" class="text-sm text-destructive">{{ fieldErrors.dkp_enabled }}</p>
      </section>

      <footer class="flex flex-wrap items-center justify-end gap-3 rounded-b-2xl bg-muted/20 px-5 py-4 sm:px-6">
        <p v-if="saved" role="status" class="text-sm text-muted-foreground">Настройки сохранены</p>
        <Button
          type="submit"
          class="min-h-11 rounded-lg"
          :disabled="saving || (canEditGuildData && !name.trim()) || (canChangeLocalizationServer && !selectedServerId)"
        >
          {{ saving ? 'Сохранение…' : 'Сохранить настройки' }}
        </Button>
      </footer>
    </form>
  </Card>
</template>

