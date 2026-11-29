<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight } from '@lucide/vue';
import GuildFacts from '@/entities/guild/GuildFacts.vue';
import GuildRecruitmentStatus from '@/entities/guild/GuildRecruitmentStatus.vue';
import type { Guild } from '@/shared/api/guildsApi';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import { Avatar, Badge, Button } from '@/shared/ui';

const props = defineProps<{
  guild: Guild;
  showGameName: boolean;
}>();

const logo = computed(() => storageImageUrl(props.guild.logo_card_url || props.guild.logo_url));
</script>

<template>
  <article
    :aria-labelledby="`guild-title-${guild.id}`"
    class="flex min-w-0 flex-col rounded-2xl border bg-card text-card-foreground"
  >
    <div class="grid flex-1 content-start gap-5 p-5 sm:p-6">
      <header class="flex items-center gap-4">
        <Avatar
          :src="logo"
          alt=""
          :fallback="guild.name.trim().charAt(0).toUpperCase()"
          aria-hidden="true"
          class="size-16 rounded-xl border bg-muted [&>span]:rounded-none [&>span]:text-2xl"
        />
        <div class="grid min-w-0 gap-1">
          <GuildRecruitmentStatus :recruiting="guild.is_recruiting" />
          <h2 :id="`guild-title-${guild.id}`" class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
            {{ guild.name }}
          </h2>
          <p v-if="showGameName && guild.game" class="text-sm text-muted-foreground">{{ guild.game.name }}</p>
        </div>
      </header>

      <GuildFacts :guild="guild" class="border-t pt-4" />

      <ul v-if="guild.tags?.length" aria-label="Теги гильдии" class="flex flex-wrap gap-1.5">
        <li v-for="tag in guild.tags" :key="tag.id" class="max-w-full">
          <Badge variant="outline" class="rounded-full bg-muted/40 px-2.5 font-normal wrap-anywhere">
            {{ tag.name }}
          </Badge>
        </li>
      </ul>
    </div>

    <footer class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t px-5 py-2.5 sm:px-6">
      <RouterLink
        :to="{ name: 'guild-info', params: { id: guild.id } }"
        class="reading-link inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
      >
        О гильдии
        <ArrowRight class="size-4" aria-hidden="true" />
      </RouterLink>
      <Button v-if="guild.is_recruiting" as-child variant="outline" size="sm" class="min-h-10 rounded-lg">
        <RouterLink :to="{ name: 'guild-application-form', params: { id: guild.id } }">
          Подать заявку
        </RouterLink>
      </Button>
    </footer>
  </article>
</template>
