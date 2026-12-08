<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/shared/ui';
import RelativeTime from '@/shared/ui/relative-time/RelativeTime.vue';
import { getLandingCtaClickStats, type LandingCtaClickStats } from '@/shared/api/landingApi';
import { HOME_CREATE_GUILD_LABEL } from '@/seo/homePageSeo';
import { ref, onMounted } from 'vue';

const stats = ref<LandingCtaClickStats | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);

const cookieButtons = [
  { field: 'cookie_necessary_clicks', label: 'Только необходимые' },
  { field: 'cookie_allow_all_clicks', label: 'Разрешить все' },
] as const;

async function load() {
  loading.value = true;
  error.value = null;
  try {
    stats.value = await getLandingCtaClickStats();
  } catch (e: unknown) {
    const err = e as Error & { message?: string };
    error.value = err.message ?? 'Не удалось загрузить данные';
    stats.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="container py-8 md:py-12">
    <div class="mx-auto max-w-4xl">
      <h1 class="mb-2 text-3xl font-bold tracking-tight">Клики на лендинге</h1>
      <p class="mb-8 max-w-2xl text-muted-foreground">
        Нажатия на кнопки регистрации на главной странице и выбор посетителей в настройках cookies.
      </p>

      <HistoryRetentionNote kind="clicks" class="mb-4" />
      <div class="mb-6 flex flex-wrap gap-3">
        <Button type="button" variant="outline" :disabled="loading" @click="load">Обновить</Button>
      </div>

      <div v-if="error" class="mb-6 rounded-md bg-destructive/10 p-4 text-destructive">
        {{ error }}
      </div>

      <div v-if="loading" class="text-muted-foreground">Загрузка...</div>

      <div v-else-if="stats" class="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader class="pb-2">
            <CardTitle class="text-base font-medium text-muted-foreground">Всего по кнопкам регистрации</CardTitle>
          </CardHeader>
          <CardContent>
            <p class="text-3xl font-bold tabular-nums">{{ stats.total }}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader class="pb-2">
            <CardTitle class="text-base font-medium text-muted-foreground">«{{ HOME_CREATE_GUILD_LABEL }}»</CardTitle>
          </CardHeader>
          <CardContent>
            <p class="text-3xl font-bold tabular-nums">{{ stats.start_free }}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader class="pb-2">
            <CardTitle class="text-base font-medium text-muted-foreground">«Создать аккаунт»</CardTitle>
          </CardHeader>
          <CardContent>
            <p class="text-3xl font-bold tabular-nums">{{ stats.create_account }}</p>
          </CardContent>
        </Card>
      </div>

      <p v-if="stats?.last_click_at" class="mt-6 text-sm text-muted-foreground">
        Последний клик по кнопке регистрации:
        <RelativeTime :date="stats.last_click_at" tag="time" class="font-medium text-foreground" />
      </p>

      <section v-if="stats && !loading" class="mt-8" aria-labelledby="cookie-clicks-heading">
        <h2 id="cookie-clicks-heading" class="mb-4 text-xl font-semibold">Настройки cookies</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <Card v-for="button in cookieButtons" :key="button.field">
            <CardHeader class="pb-2">
              <CardTitle class="text-base font-medium text-muted-foreground">{{ button.label }}</CardTitle>
            </CardHeader>
            <CardContent>
              <p class="text-3xl font-bold tabular-nums">{{ stats[button.field] }}</p>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  </div>
</template>
