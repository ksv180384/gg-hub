<script setup lang="ts">
import { ref } from 'vue';
import { guildsApi, type GuildRole } from '@/shared/api/guildsApi';
import { Button, Input, Label, Spinner } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{ guildId: number }>();
const emit = defineEmits<{
  created: [role: GuildRole];
  close: [];
}>();

const name = ref('');
const creating = ref(false);
const error = ref('');

async function createRole() {
  const trimmed = name.value.trim();
  if (!trimmed || creating.value) return;
  creating.value = true;
  error.value = '';
  try {
    const role = await guildsApi.createGuildRole(props.guildId, { name: trimmed });
    emit('created', role);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось создать роль.';
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <TitledModal open size="compact" title="Новая роль" :busy="creating" @close="emit('close')">
    <form id="new-guild-role" class="grid gap-2" @submit.prevent="createRole">
      <Label for="new-role-name">Название роли</Label>
      <Input
        id="new-role-name"
        v-model="name"
        required
        maxlength="255"
        :disabled="creating"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? 'role-name-error' : undefined"
        @update:model-value="error = ''"
      />
      <p v-if="error" id="role-name-error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </form>
    <template #footer>
      <Button variant="outline" :disabled="creating" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="new-guild-role" :disabled="creating || !name.trim()">
        <Spinner v-if="creating" />
        Создать роль
      </Button>
    </template>
  </TitledModal>
</template>
