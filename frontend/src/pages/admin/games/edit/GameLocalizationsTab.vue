<script setup lang="ts">
import { Button, Card, Input, Label } from '@/shared/ui';
import { gamesApi, type Game } from '@/shared/api/gamesApi';
import { ref } from 'vue';

const props = defineProps<{ game: Game }>();
const emit = defineEmits<{ (e: 'update:game', game: Game): void }>();

const locCode = ref('');
const locName = ref('');
const locSubmitting = ref(false);
const locError = ref<string | null>(null);

async function submitLocalization() {
  if (locSubmitting.value || !locCode.value.trim() || !locName.value.trim()) return;
  locSubmitting.value = true;
  locError.value = null;
  try {
    await gamesApi.createLocalization(props.game.id, {
      code: locCode.value.trim(),
      name: locName.value.trim(),
    });
    locCode.value = '';
    locName.value = '';
    const updated = await gamesApi.getGame(props.game.id);
    emit('update:game', updated);
  } catch (e: unknown) {
    const err = e as Error & { errors?: Record<string, string[]> };
    locError.value =
      err.errors?.code?.[0] ?? err.errors?.name?.[0] ?? err.message ?? 'Ошибка добавления локализации';
  } finally {
    locSubmitting.value = false;
  }
}
</script>

<template>
  <section class="space-y-4" aria-labelledby="localizations-heading">
    <div>
      <h2 id="localizations-heading" class="text-xl font-semibold tracking-tight">Локализации</h2>
      <p class="mt-1 text-sm text-muted-foreground">Языковые и региональные версии игры.</p>
    </div>
    <Card class="overflow-hidden shadow-none">
      <ul v-if="game.localizations?.length" class="divide-y">
        <li
          v-for="loc in game.localizations"
          :key="loc.id"
          class="flex flex-wrap items-center gap-3 px-5 py-3"
        >
          <span class="rounded-md border bg-muted/40 px-2 py-1 text-xs font-semibold uppercase tracking-wide">
            {{ loc.code }}
          </span>
          <span class="break-words font-medium">{{ loc.name }}</span>
        </li>
      </ul>
      <p v-else class="p-5 text-sm text-muted-foreground">У игры пока нет локализаций.</p>
    </Card>
    <Card class="space-y-4 p-5 shadow-none sm:p-6">
      <h3 class="font-semibold">Новая локализация</h3>
      <form class="space-y-4" @submit.prevent="submitLocalization">
        <div class="grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <div class="space-y-2">
            <Label for="edit-loc-code">Код</Label>
            <Input id="edit-loc-code" v-model="locCode" placeholder="ru" maxlength="16" required />
          </div>
          <div class="space-y-2">
            <Label for="edit-loc-name">Название</Label>
            <Input id="edit-loc-name" v-model="locName" placeholder="Русский" required />
          </div>
        </div>
        <p v-if="locError" role="alert" class="text-sm text-destructive">{{ locError }}</p>
        <Button type="submit" :disabled="locSubmitting || !locCode.trim() || !locName.trim()">
          {{ locSubmitting ? 'Сохранение…' : 'Добавить локализацию' }}
        </Button>
      </form>
    </Card>
  </section>
</template>
