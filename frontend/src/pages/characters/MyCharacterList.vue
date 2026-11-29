<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { Pencil, Trash2, UsersRound } from '@lucide/vue';
import { charactersApi, type Character } from '@/shared/api/charactersApi';
import { getErrorMessage } from '@/shared/lib/errorMessage';
import { Button, Card, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import DirectoryCharacterCard from './DirectoryCharacterCard.vue';

const props = defineProps<{ gameId: number }>();
const characters = ref<Character[]>([]);
const loading = ref(true);
const failed = ref(false);
const sortedCharacters = computed(() => [...characters.value].sort(
  (a, b) => Number(Boolean(b.is_main)) - Number(Boolean(a.is_main)),
));
const deleteTarget = ref<Character | null>(null);
const deleting = ref(false);
const deleteError = ref('');

async function loadCharacters() {
  loading.value = true;
  failed.value = false;
  try {
    characters.value = await charactersApi.getCharacters(props.gameId);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

function askToDelete(character: Character) {
  deleteError.value = '';
  deleteTarget.value = character;
}

async function confirmDeletion() {
  const target = deleteTarget.value;
  if (!target || deleting.value) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await charactersApi.deleteCharacter(target.id);
    characters.value = characters.value.filter(character => character.id !== target.id);
    deleteTarget.value = null;
  } catch (cause) {
    deleteError.value = getErrorMessage(cause, { fallback: 'Не удалось удалить персонажа.' });
  } finally {
    deleting.value = false;
  }
}

onMounted(loadCharacters);
</script>

<template>
  <div v-if="loading" role="status" class="my-character-grid">
    <span class="sr-only">Загрузка персонажей…</span>
    <Card v-for="i in 2" :key="i" aria-hidden="true" class="grid gap-4 rounded-2xl p-5 shadow-none">
      <div class="flex items-center gap-4">
        <Skeleton class="size-14 shrink-0 rounded-xl sm:size-16" />
        <Skeleton class="h-5 w-2/5" />
      </div>
      <Skeleton class="h-4 w-2/3" />
      <Skeleton class="h-9 w-full" />
    </Card>
  </div>
  <Card v-else-if="failed" class="grid justify-items-start gap-3 rounded-2xl p-6 shadow-none">
    <p role="alert" class="font-medium">Не удалось загрузить ваших персонажей.</p>
    <Button variant="outline" @click="loadCharacters">Повторить</Button>
  </Card>
  <Card v-else-if="!characters.length" role="status" class="grid justify-items-center gap-3 rounded-2xl px-5 py-12 text-center shadow-none">
    <UsersRound class="size-8 text-muted-foreground" aria-hidden="true" />
    <p class="font-medium">У вас пока нет персонажей в этой игре.</p>
    <p class="text-sm text-muted-foreground">Добавьте первого персонажа, чтобы подать заявку в гильдию.</p>
  </Card>
  <div v-else class="grid min-w-0 gap-3">
    <p role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
      Всего персонажей <strong class="text-foreground tabular-nums">{{ characters.length }}</strong>
    </p>
    <div class="my-character-grid">
      <DirectoryCharacterCard v-for="character in sortedCharacters" :key="character.id" :character="character">
        <template #actions>
          <RouterLink
            :to="{ name: 'my-characters-edit', params: { id: character.id } }"
            class="reading-link inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold"
          >
            <Pencil class="size-4" aria-hidden="true" />
            Редактировать
          </RouterLink>
          <Button
            variant="ghost"
            size="icon"
            class="size-11 rounded-lg hover:bg-destructive/10 hover:text-destructive"
            :aria-label="`Удалить персонажа «${character.name}»`"
            title="Удалить персонажа"
            @click="askToDelete(character)"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </template>
      </DirectoryCharacterCard>
    </div>
  </div>

  <ConfirmDialog
    :open="deleteTarget !== null"
    title="Удалить персонажа?"
    aria-describedby="delete-character-name delete-character-description"
    confirm-label="Удалить персонажа"
    :loading="deleting"
    class="reading-theme max-md:[&_button]:min-h-11"
    @update:open="!$event && !deleting && (deleteTarget = null)"
    @confirm="confirmDeletion"
  >
    <template #description>
      <span class="my-3 flex items-center gap-3 rounded-xl border bg-muted/25 px-4 py-3">
        <Trash2 class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <strong id="delete-character-name" class="text-foreground wrap-anywhere">{{ deleteTarget?.name }}</strong>
      </span>
      <span id="delete-character-description">Персонаж будет удалён без возможности восстановления.</span>
      <span v-if="deleteError" role="alert" class="mt-3 block text-destructive">{{ deleteError }}</span>
    </template>
  </ConfirmDialog>
</template>

<style scoped>
.my-character-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  gap: 1rem;
}
</style>
