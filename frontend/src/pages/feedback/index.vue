<script setup lang="ts">
import { computed, ref } from 'vue';
import { sendFeedback } from '@/shared/api/feedbackApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { Button, Card, CardContent, Label } from '@/shared/ui';

const maxLength = 4000;
const message = ref('');
const length = computed(() => Array.from(message.value.trim()).length);
const sending = ref(false);
const error = ref('');
const receipt = ref<number | null>(null);

async function submit() {
  if (sending.value || length.value === 0 || length.value > maxLength) return;
  sending.value = true;
  error.value = '';
  try {
    receipt.value = await sendFeedback(message.value.trim());
    message.value = '';
  } catch (cause) {
    error.value = getErrorMessage(cause, { fallback: 'Не удалось отправить обращение.' });
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <div class="container max-w-2xl py-8 md:py-12">
    <h1 class="mb-6 text-3xl font-bold tracking-tight">Обратная связь</h1>
    <Card>
      <CardContent class="pt-6">
        <div v-if="receipt !== null" class="space-y-4">
          <p role="status">Обращение №{{ receipt }} отправлено администратору.</p>
          <Button variant="outline" @click="receipt = null">Написать ещё</Button>
        </div>
        <form v-else class="grid gap-4" @submit.prevent="submit">
          <Label for="feedback-message">Сообщение администратору</Label>
          <textarea
            id="feedback-message"
            v-model="message"
            required
            rows="7"
            :disabled="sending"
            :aria-invalid="length > maxLength"
            aria-describedby="feedback-length"
            class="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring"
          />
          <p
            id="feedback-length"
            class="text-right text-sm tabular-nums text-muted-foreground"
            :class="{ 'text-destructive': length > maxLength }"
          >
            {{ length }} / {{ maxLength }} символов
          </p>
          <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
          <Button
            type="submit"
            class="justify-self-start"
            :disabled="sending || length === 0 || length > maxLength"
          >
            {{ sending ? 'Отправка…' : 'Отправить' }}
          </Button>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
