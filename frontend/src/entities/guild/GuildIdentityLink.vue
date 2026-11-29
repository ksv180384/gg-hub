<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import type { Guild } from '@/shared/api/guildsApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar } from '@/shared/ui';
import { guildInitials } from './guildInitials';

defineProps<{ guild: Guild }>();
</script>

<template>
  <RouterLink
    :to="{ name: 'guild-info', params: { id: guild.id } }"
    :aria-label="'О гильдии «' + guild.name + '»'"
    class="inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-lg text-sm font-semibold"
  >
    <Avatar
      aria-hidden="true"
      class="size-8 rounded-lg"
      fallback-class="rounded-lg text-xs"
      :src="storageImageUrl(guild.logo_card_url || guild.logo_url)"
      :fallback="guildInitials(guild.name)"
      alt=""
    />
    <span class="reading-link min-w-0 wrap-anywhere">{{ guild.name }}</span>
    <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
  </RouterLink>
</template>
