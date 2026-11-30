<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { getAdminFeedback, type FeedbackPage } from '@/shared/api/feedbackApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { Button, Card, CardContent, RelativeTime } from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const messages = ref<FeedbackPage['data']>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(false);
const error = ref('');

async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const page = await getAdminFeedback(nextCursor.value);
    messages.value.push(...page.data);
    nextCursor.value = page.meta.next_cursor;
  } catch (cause) {
    error.value = getErrorMessage(cause, { fallback: 'Не удалось загрузить обращения.' });
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="container max-w-4xl space-y-5 py-8 md:py-12">
    <h1 class="text-3xl font-bold tracking-tight">Обращения</h1>
    <ol v-if="messages.length" aria-label="Обращения пользователей" class="grid gap-4">
      <li v-for="item in messages" :key="item.id">
        <Card>
          <CardContent class="space-y-3 pt-6">
            <header class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 class="font-semibold">Обращение №{{ item.id }}</h2>
              <RelativeTime
                tag="time"
                :date="item.created_at"
                :timezone="auth.user?.timezone ?? undefined"
                class="text-sm text-muted-foreground"
              />
            </header>
            <RouterLink
              v-if="item.user"
              :to="'/admin/users/' + item.user.id"
              class="block break-words text-sm underline underline-offset-4"
            >
              {{ item.user.name }} · {{ item.user.email }}
            </RouterLink>
            <p v-else class="text-sm text-muted-foreground">Аккаунт удалён</p>
            <p class="whitespace-pre-wrap break-words">{{ item.message }}</p>
          </CardContent>
        </Card>
      </li>
    </ol>
    <p v-else-if="!loading && !error" class="text-muted-foreground">Обращений пока нет.</p>
    <p v-if="loading" role="status" class="text-muted-foreground">Загрузка обращений…</p>
    <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
    <Button v-if="error || nextCursor" variant="outline" :disabled="loading" @click="load">
      {{ error ? 'Повторить загрузку' : 'Показать ещё' }}
    </Button>
  </div>
</template>
