<script setup lang="ts">
import { computed, ref } from 'vue';
import { DialogDescription, DialogTitle } from 'radix-vue';
import type { ModeratedComment } from '@/shared/api/commentsApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { Button, Label, ResponsiveModal } from '@/shared/ui';

const props = defineProps<{
  comment: ModeratedComment;
  action: 'hide' | 'delete';
  save: (id: number, reason: string) => Promise<unknown>;
}>();

const emit = defineEmits<{
  close: [];
  saved: [message: string];
}>();

const reason = ref('');
const submitting = ref(false);
const error = ref('');
const deleting = computed(() => props.action === 'delete');
const verb = computed(() => deleting.value ? 'Удалить' : 'Скрыть');

async function submit() {
  const trimmed = reason.value.trim();
  if (!trimmed || submitting.value) return;

  error.value = '';
  submitting.value = true;
  try {
    await props.save(props.comment.id, trimmed);
    emit('saved', deleting.value ? 'Комментарий удалён' : 'Комментарий скрыт');
  } catch (cause) {
    error.value = getErrorMessage(cause, { fallback: 'Не удалось сохранить решение. Попробуйте ещё раз.' });
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <ResponsiveModal :open="true" :dismissible="!submitting" @update:open="emit('close')">
    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-1">
        <DialogTitle class="text-xl font-semibold">{{ verb }} комментарий</DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground">
          {{ deleting ? 'Комментарий исчезнет из обсуждения.' : 'Комментарий можно будет снова показать.' }}
          Автор получит уведомление с причиной.
        </DialogDescription>
      </div>
      <blockquote class="rounded-lg border-l-2 border-primary/40 bg-muted/45 px-3 py-2 text-sm">
        <p class="font-semibold wrap-anywhere">{{ comment.author_name }}</p>
        <p class="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap wrap-anywhere">{{ comment.body }}</p>
      </blockquote>
      <div class="space-y-2">
        <Label for="moderation-reason">{{ deleting ? 'Причина удаления' : 'Причина скрытия' }}</Label>
        <textarea
          id="moderation-reason"
          v-model="reason"
          required
          maxlength="1000"
          rows="3"
          placeholder="Укажите, какое правило нарушено"
          class="block w-full resize-y rounded-md border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          :disabled="submitting"
        />
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button variant="outline" :disabled="submitting" @click="emit('close')">Отмена</Button>
        <Button type="submit" :variant="deleting ? 'destructive' : 'default'" :disabled="submitting || !reason.trim()">
          {{ submitting ? 'Сохранение…' : verb }}
        </Button>
      </div>
    </form>
  </ResponsiveModal>
</template>
