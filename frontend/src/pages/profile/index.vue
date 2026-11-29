<script setup lang="ts">
import { ref } from 'vue';
import { Check, KeyRound } from '@lucide/vue';
import { useAuthStore } from '@/stores/auth';
import { Button, Card } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import ProfileDetailsForm from './ProfileDetailsForm.vue';
import ProfilePasswordDialog from './ProfilePasswordDialog.vue';
import ProfileThemeCard from './ProfileThemeCard.vue';

const auth = useAuthStore();
const passwordOpen = ref(false);
const passwordChanged = ref(false);

function passwordSaved() {
  passwordOpen.value = false;
  passwordChanged.value = true;
}
</script>

<template>
  <JournalFeed v-if="auth.user" aria-labelledby="profile-title">
    <h1 id="profile-title" class="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
      Профиль
    </h1>

    <div class="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <ProfileDetailsForm :key="auth.user.id" :user="auth.user" />
      <div class="grid min-w-0 gap-4">
        <ProfileThemeCard />
        <Card class="grid min-w-0 gap-4 rounded-2xl p-4 shadow-none sm:p-6">
          <h2 class="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <KeyRound class="size-5 text-muted-foreground" aria-hidden="true" />
            Пароль
          </h2>
          <p v-if="passwordChanged" role="status" class="flex items-center gap-2 text-sm">
            <Check class="size-4" aria-hidden="true" />
            Пароль успешно изменён.
          </p>
          <Button
            variant="outline"
            class="min-h-10 justify-self-start rounded-lg"
            :disabled="auth.loading"
            @click="passwordOpen = true"
          >
            Сменить пароль
          </Button>
        </Card>
      </div>
    </div>

    <ProfilePasswordDialog
      v-if="passwordOpen"
      @close="passwordOpen = false"
      @saved="passwordSaved"
    />
  </JournalFeed>
</template>
