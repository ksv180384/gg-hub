<script setup lang="ts">
import { reactive } from 'vue';
import { ArrowLeft, LogOut, Trash2 } from '@lucide/vue';
import { TabsContent, TabsRoot } from 'radix-vue';
import { Button, Spinner } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { useGuildSettingsModel, type TabId } from '@/features/guild-settings';
import GuildSettingsSummary from './GuildSettingsSummary.vue';
import TabsHeader from './TabsHeader.vue';
import SettingsTab from './tabs/SettingsTab.vue';
import GuildTextTab from './tabs/GuildTextTab.vue';
import ApplicationTab from './tabs/ApplicationTab.vue';
import DiscordTab from './tabs/DiscordTab.vue';
import ApplicationFieldModal from './modals/ApplicationFieldModal.vue';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import TagDeleteConfirm from './modals/TagDeleteConfirm.vue';
import LeaveGuildConfirm from './modals/LeaveGuildConfirm.vue';
import DeleteGuildConfirm from './modals/DeleteGuildConfirm.vue';
import LeaderChangeConfirm from './modals/LeaderChangeConfirm.vue';

// Важно: template не разворачивает refs по цепочке `model.foo`.
// `reactive()` даёт ref-unwrapping для свойств объекта, чтобы вниз не прокидывались Ref<...>.
const model = reactive(useGuildSettingsModel());
</script>

<template>
  <JournalFeed class="guild-settings min-w-0">
    <div class="grid gap-4">
      <RouterLink
        :to="{ name: 'guilds' }"
        class="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        Каталог гильдий
      </RouterLink>
      <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">Настройки гильдии</h1>
    </div>

    <div v-if="model.loading" role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner class="size-4" />
      Загрузка настроек…
    </div>
    <div v-else-if="!model.guild && model.error" class="flex flex-wrap items-center gap-3">
      <p role="alert" class="text-sm text-destructive">{{ model.error }}</p>
      <Button variant="outline" @click="model.loadGuild">Повторить</Button>
    </div>
    <template v-else-if="model.guild">
      <GuildSettingsSummary
        :guild="model.guild"
        :can-edit="model.canEditGuildData"
        :saving="model.saving"
        :accept-images="model.ACCEPT_IMAGES"
        :drag-over="model.dragOver"
        :logo-display-url="model.logoDisplayUrl"
        @logo-change="model.onLogoChange"
        @logo-drag-over="model.onLogoDragOver"
        @logo-drag-leave="model.onLogoDragLeave"
        @logo-drop="model.onLogoDrop"
        @remove-logo="model.removeLogoAndSave"
      />

      <TabsRoot
        :model-value="model.activeTab"
        class="grid min-w-0 gap-4"
        @update:model-value="model.activeTab = $event as TabId"
      >
        <TabsHeader :tabs="model.visibleTabs" />
        <p v-if="model.error" role="alert" class="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
          {{ model.error }}
        </p>
        <TabsContent value="settings" class="min-w-0 focus-visible:outline-ring">
          <SettingsTab
            :can-edit-guild-data="model.canEditGuildData"
            :can-edit-guild-tags="model.canEditGuildTags"
            :can-open-guild-tag-picker="model.canOpenGuildTagPicker"
            :can-create-guild-tag="model.canCreateGuildTag"
            :can-delete-guild-tag="model.canDeleteGuildTag"
            :can-change-guild-leader="model.canChangeGuildLeader"
            :leader-roster-members="model.leaderRosterMembers"
            :selected-leader-character-id="model.selectedLeaderCharacterId"
            :name="model.name"
            :selected-localization-id="model.selectedLocalizationId"
            :selected-server-id="model.selectedServerId"
            :dkp-enabled="model.dkpEnabled"
            :can-change-localization-server="model.canChangeLocalizationServer"
            :available-localizations="model.availableLocalizations"
            :servers="model.servers"
            :all-tags="model.allTags"
            :selected-tag-ids="model.selectedTagIds"
            :guild-id="model.guildId"
            :saving="model.saving"
            :saved="model.settingsSaved"
            :field-errors="model.fieldErrors"
            :localization-server-info="model.LOCALIZATION_SERVER_INFO"
            @update:name="model.name = $event"
            @update:selectedLocalizationId="model.selectLocalization"
            @update:selectedServerId="model.selectedServerId = $event"
            @update:dkpEnabled="model.dkpEnabled = $event"
            @update:selectedLeaderCharacterId="model.selectedLeaderCharacterId = $event"
            @save="model.saveSettings"
            @toggleTag="model.toggleTag"
            @update:allTags="model.allTags = $event"
            @update:selectedTagIds="model.selectedTagIds = $event"
            @deleteTag="model.openTagDeleteConfirm"
          />
        </TabsContent>

        <TabsContent value="about" class="min-w-0 focus-visible:outline-ring">
          <GuildTextTab
            kind="about"
            :can-edit="model.canEditAbout"
            :saving="model.saving"
            :model-value="model.aboutText"
            :preview-mode="model.aboutPreviewMode"
            :published-text="model.guild?.about_text ?? null"
            @update:modelValue="model.aboutText = $event"
            @update:previewMode="model.aboutPreviewMode = $event"
            @save="model.saveAbout"
          />
        </TabsContent>

        <TabsContent value="charter" class="min-w-0 focus-visible:outline-ring">
          <GuildTextTab
            kind="charter"
            :can-edit="model.canEditCharter"
            :saving="model.saving"
            :model-value="model.charterText"
            :preview-mode="model.charterPreviewMode"
            :published-text="model.guild?.charter_text ?? null"
            @update:modelValue="model.charterText = $event"
            @update:previewMode="model.charterPreviewMode = $event"
            @save="model.saveCharter"
          />
        </TabsContent>

        <TabsContent value="application" class="min-w-0 focus-visible:outline-ring">
          <ApplicationTab
            :application-short-url="model.applicationShortUrl"
            :guild-page-short-url="model.guildPageShortUrl"
            :description-text="model.applicationFormDescription"
            :description-saving="model.saving"
            :fields="model.applicationFormFields"
            :saving="model.applicationFieldSaving"
            :is-recruiting="model.isRecruiting"
            :toggling-recruiting="model.togglingRecruiting"
            :is-select-or-multiselect="model.isSelectOrMultiselect"
            @update:descriptionText="model.applicationFormDescription = $event"
            @save-description="model.saveApplicationFormDescription"
            @add="model.openAddApplicationFieldModal"
            @edit="model.openEditApplicationFieldModal"
            @request-delete="model.requestApplicationFieldDeletion"
            @toggleRecruiting="model.toggleRecruiting"
          />
        </TabsContent>

        <TabsContent value="discord" class="min-w-0 focus-visible:outline-ring">
          <DiscordTab
            :webhook-url="model.discordWebhookUrl"
            :webhook-error="model.discordWebhookError"
            :notifications="model.discordNotifications"
            :saving="model.discordSaving"
            :saving-notification-key="model.discordNotifySavingKey"
            @update:webhookUrl="model.discordWebhookUrl = $event"
            @notification-change="model.saveDiscordNotification"
            @save="model.saveDiscord"
          />
        </TabsContent>
      </TabsRoot>

      <div class="grid gap-5 border-t pt-5 sm:grid-cols-2 sm:gap-8">
        <div class="grid content-start justify-items-start gap-2">
          <Button
            variant="outline"
            class="min-h-10"
            aria-describedby="guild-leave-hint"
            :disabled="!model.leaveGuildCharacters.length || model.leaving"
            @click="model.leaveDialogOpen = true"
          >
            <LogOut aria-hidden="true" />
            Покинуть гильдию
          </Button>
          <p id="guild-leave-hint" class="text-sm text-muted-foreground">{{ model.leaveGuildHint }}</p>
          <p v-if="model.leaveError" role="alert" class="text-sm text-destructive">{{ model.leaveError }}</p>
        </div>
        <div class="grid content-start justify-items-start gap-2">
          <Button
            variant="outline"
            class="min-h-10 text-destructive hover:text-destructive"
            aria-describedby="guild-delete-hint"
            :disabled="!model.canDeleteGuild || model.deletingGuild"
            @click="model.deleteGuildDialogOpen = true"
          >
            <Trash2 aria-hidden="true" />
            Удалить гильдию
          </Button>
          <p id="guild-delete-hint" class="text-sm text-muted-foreground">
            <template v-if="model.canDeleteGuild">
              Ваш персонаж остался в гильдии один. После подтверждения гильдия будет удалена.
            </template>
            <template v-else-if="model.canChangeGuildLeader">
              Удаление станет доступно, когда в составе останется только ваш персонаж-лидер.
            </template>
            <template v-else>
              Удалить гильдию может только её лидер, когда его персонаж останется единственным участником.
            </template>
          </p>
          <p v-if="model.deleteGuildError" role="alert" class="text-sm text-destructive">{{ model.deleteGuildError }}</p>
        </div>
      </div>
    </template>

    <ApplicationFieldModal
      :open="model.applicationFieldModalOpen"
      :saving="model.applicationFieldSaving"
      :edit-index="model.applicationFieldEditIndex"
      :name="model.applicationFieldName"
      :type="model.applicationFieldType"
      :required="model.applicationFieldRequired"
      :options="model.applicationFieldOptions"
      :type-options="model.APPLICATION_FIELD_TYPE_OPTIONS"
      :is-select-or-multiselect="model.isSelectOrMultiselect"
      @update:open="!$event && model.closeApplicationFieldModal()"
      @update:name="model.applicationFieldName = $event"
      @update:type="model.applicationFieldType = $event"
      @update:required="model.applicationFieldRequired = $event"
      @add-option="model.addApplicationFieldOption"
      @remove-option="model.removeApplicationFieldOption"
      @set-option="model.setApplicationFieldOptionValue($event.index, $event.value)"
      @cancel="model.closeApplicationFieldModal"
      @save="model.saveApplicationFieldModal"
    />

    <ConfirmDialog
      class="reading-theme max-md:[&_button]:min-h-11 max-md:[&_button]:flex-1"
      :open="model.applicationFieldToDelete !== null"
      title="Удалить поле из заявки?"
      aria-describedby="application-field-delete-name application-field-delete-description"
      confirm-label="Удалить поле"
      cancel-label="Отмена"
      :loading="model.applicationFieldSaving"
      @update:open="!$event && (model.applicationFieldToDelete = null)"
      @confirm="model.confirmApplicationFieldDeletion"
    >
      <template #description>
        <span class="my-3 flex items-center gap-3 rounded-xl border bg-muted/25 px-3 py-2.5">
          <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive">
            <Trash2 class="size-4" aria-hidden="true" />
          </span>
          <strong id="application-field-delete-name" class="font-medium text-foreground wrap-anywhere">
            {{ model.applicationFieldToDelete?.name }}
          </strong>
        </span>
        <span id="application-field-delete-description">Это поле исчезнет из формы заявки в гильдию.</span>
        <span v-if="model.applicationFieldDeleteError" role="alert" class="mt-2 block text-destructive">
          {{ model.applicationFieldDeleteError }}
        </span>
      </template>
    </ConfirmDialog>

    <TagDeleteConfirm
      :open="model.tagDeleteDialogOpen"
      :tag="model.tagToDelete"
      :loading="model.tagDeleteLoading"
      @update:open="model.tagDeleteDialogOpen = $event"
      @confirm="model.confirmDeleteTagForever"
    />

    <LeaveGuildConfirm
      :open="model.leaveDialogOpen"
      :loading="model.leaving"
      :characters="model.leaveGuildCharacters"
      :selected-character-id="model.selectedLeaveCharacterId"
      @update:open="model.leaveDialogOpen = $event"
      @update:selectedCharacterId="model.selectedLeaveCharacterId = $event"
      @confirm="model.confirmLeaveGuild"
    />

    <DeleteGuildConfirm
      :open="model.deleteGuildDialogOpen"
      :loading="model.deletingGuild"
      @update:open="model.deleteGuildDialogOpen = $event"
      @confirm="model.confirmDeleteGuild"
    />

    <LeaderChangeConfirm
      :open="model.leaderChangeDialogOpen"
      :new-leader-name="model.selectedNewLeaderName"
      :loading="model.saving"
      @update:open="model.leaderChangeDialogOpen = $event"
      @confirm="model.confirmLeaderChange"
    />
  </JournalFeed>
</template>

<style scoped>
.guild-settings {
  max-width: 58rem;
}
</style>

