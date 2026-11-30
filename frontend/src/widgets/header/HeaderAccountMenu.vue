<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ContactRound, FileText, LogOut, Mail, Swords, UsersRound } from '@lucide/vue';
import {
  Avatar,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { useAuthStore } from '@/stores/auth';
import { useSiteContextStore } from '@/stores/siteContext';
import HeaderActionButton from './HeaderActionButton.vue';
import HeaderThemeChoices from './HeaderThemeChoices.vue';

const auth = useAuthStore();
const siteContext = useSiteContextStore();
const route = useRoute();
const initials = computed(() => (auth.user?.name?.slice(0, 2) || '??').toUpperCase());
const links = computed(() => [
  { to: '/profile', label: 'Профиль', icon: ContactRound },
  { to: '/my-characters', label: 'Мои персонажи', icon: Swords },
  ...(siteContext.game ? [{ to: '/my-constant-parties', label: 'Мои КП', icon: UsersRound }] : []),
  { to: '/my-posts', label: 'Мои посты', icon: FileText },
  { to: '/feedback', label: 'Обратная связь', icon: Mail },
]);
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <HeaderActionButton label="Меню пользователя" caption="Профиль">
        <Avatar
          :src="auth.user?.avatar_url ?? undefined"
          :fallback="initials"
          class="size-6 rounded-full ring-1 ring-border md:size-8"
          fallback-class="bg-foreground text-background text-[10px] md:text-xs"
        />
      </HeaderActionButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      :side-offset="8"
      :collision-padding="8"
      class="reading-theme w-72 max-w-[calc(100vw-1rem)] max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto rounded-2xl p-1.5 shadow-xl"
    >
      <DropdownMenuLabel class="account-summary flex items-center gap-3 rounded-xl p-3.5">
        <Avatar
          :src="auth.user?.avatar_url ?? undefined"
          :fallback="initials"
          class="size-11 rounded-full ring-2 ring-card"
          fallback-class="bg-foreground text-background"
        />
        <span class="grid min-w-0 gap-0.5">
          <span class="truncate text-base font-semibold">{{ auth.user?.name }}</span>
          <span class="truncate text-xs font-normal text-muted-foreground">{{ auth.user?.email }}</span>
        </span>
      </DropdownMenuLabel>
      <DropdownMenuGroup class="grid gap-0.5 py-1.5">
        <DropdownMenuItem
          v-for="link in links"
          :key="link.to"
          as-child
          class="min-h-10 cursor-pointer gap-3 rounded-lg px-3 font-medium aria-current:bg-muted"
        >
          <RouterLink
            :to="link.to"
            :aria-current="route.path === link.to ? 'page' : undefined"
          >
            <component :is="link.icon" aria-hidden="true" class="size-4 text-muted-foreground" />
            {{ link.label }}
          </RouterLink>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator class="mx-1 my-0" />
      <HeaderThemeChoices />
      <DropdownMenuSeparator class="mx-1" />
      <DropdownMenuItem
        class="min-h-10 cursor-pointer gap-3 rounded-lg px-3 text-destructive focus:bg-destructive/10 focus:text-destructive"
        @select="auth.logout()"
      >
        <LogOut class="size-4" aria-hidden="true" />
        Выйти
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<style scoped>
.account-summary {
  background: linear-gradient(115deg, var(--muted), color-mix(in srgb, var(--muted) 35%, var(--card)));
}
</style>
