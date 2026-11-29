<script setup lang="ts">
import { ref } from 'vue';
import { Button, Input, Label, Spinner } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';
import { useAuthStore } from '@/stores/auth';

const emit = defineEmits<{
  close: [];
  saved: [];
}>();

const auth = useAuthStore();
const current = ref('');
const password = ref('');
const confirmation = ref('');
const error = ref('');
const saving = ref(false);

async function save() {
  if (auth.loading) return;
  if (password.value !== confirmation.value) {
    error.value = 'Пароли не совпадают.';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    await auth.updatePassword({
      current_password: current.value,
      password: password.value,
      password_confirmation: confirmation.value,
    });
    emit('saved');
  } catch {
    error.value = auth.error || 'Не удалось изменить пароль.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <TitledModal open title="Смена пароля" size="compact" :busy="saving" @close="emit('close')">
    <form id="profile-password-form" @submit.prevent="save" @input="error = ''">
      <fieldset :disabled="saving" class="grid gap-4">
        <div class="grid gap-2">
          <Label for="current-password">Текущий пароль</Label>
          <Input id="current-password" v-model="current" type="password" autocomplete="current-password" required />
        </div>
        <div class="grid gap-2">
          <Label for="new-password">Новый пароль</Label>
          <Input id="new-password" v-model="password" type="password" autocomplete="new-password" required />
        </div>
        <div class="grid gap-2">
          <Label for="confirm-password">Подтверждение нового пароля</Label>
          <Input id="confirm-password" v-model="confirmation" type="password" autocomplete="new-password" required />
        </div>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" :disabled="saving" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="profile-password-form" :disabled="saving">
        <Spinner v-if="saving" />
        Сменить пароль
      </Button>
    </template>
  </TitledModal>
</template>
