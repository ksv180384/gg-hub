<script setup lang="ts">
import { computed, ref } from 'vue';
import { ListFilter } from '@lucide/vue';
import { applicationCommentsAdminApi, type AdminCommentFilters } from '@/shared/api/commentsApi';
import { Button, Input, Label } from '@/shared/ui';
import CommentModerationList from '../comments/CommentModerationList.vue';

const numberInput = ref('');
const applicationId = computed(() => {
  const value = numberInput.value.trim();
  const id = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(id) && id > 0 ? id : undefined;
});
const invalidNumber = computed(() => numberInput.value.trim() !== '' && applicationId.value == null);

function loadPage(filters: AdminCommentFilters) {
  return applicationCommentsAdminApi.getAdminApplicationComments({
    ...filters,
    application_id: applicationId.value,
  });
}
</script>

<template>
  <CommentModerationList
    title="Комментарии к заявкам в гильдию"
    description="Обсуждения хранятся 3 месяца со дня отправки заявки или приглашения."
    :context-id="applicationId"
    :invalid-context="invalidNumber"
    :load-page="loadPage"
    :hide-comment="applicationCommentsAdminApi.hideAdminApplicationComment"
    :show-comment="applicationCommentsAdminApi.unhideAdminApplicationComment"
    :delete-comment="applicationCommentsAdminApi.deleteAdminApplicationComment"
    @reset="numberInput = ''"
  >
    <template #filter>
      <div class="min-w-0 space-y-1.5">
        <Label for="application-number">Номер заявки</Label>
        <Input
          id="application-number"
          v-model="numberInput"
          inputmode="numeric"
          placeholder="Все заявки"
          class="h-10"
          :aria-invalid="invalidNumber"
          :aria-describedby="invalidNumber ? 'application-number-error' : undefined"
        />
        <p v-if="invalidNumber" id="application-number-error" role="alert" class="text-sm text-destructive">
          Введите целый номер заявки больше нуля.
        </p>
      </div>
    </template>
    <template #context="{ comment }">
      <div class="text-sm font-medium">
        <RouterLink
          v-if="comment.guild_id != null"
          :to="{
            name: 'guild-application-show',
            params: { id: comment.guild_id, applicationId: comment.application_id },
          }"
          class="underline decoration-muted-foreground/50 underline-offset-4 hover:text-primary"
        >
          Заявка №{{ comment.application_id }}
        </RouterLink>
        <span v-else>Заявка №{{ comment.application_id }}</span>
        <span v-if="comment.guild_name" class="ml-2 text-muted-foreground wrap-anywhere">{{ comment.guild_name }}</span>
      </div>
      <Button
        v-if="applicationId !== comment.application_id"
        size="sm"
        variant="link"
        class="h-auto p-0 text-xs"
        @click="numberInput = String(comment.application_id)"
      >
        <ListFilter aria-hidden="true" />
        Только эта заявка
      </Button>
    </template>
  </CommentModerationList>
</template>
