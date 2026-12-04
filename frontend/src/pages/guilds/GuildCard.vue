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
    class="@container min-w-0 rounded-2xl border bg-card text-card-foreground"
  >
    <div class="grid grid-cols-[clamp(6rem,34%,10rem)_minmax(0,1fr)] items-center gap-3 p-3 @sm:gap-x-5 @sm:p-4">
      <Avatar
        :src="logo"
        alt=""
        :fallback="guild.name.trim().charAt(0).toUpperCase()"
        aria-hidden="true"
        class="aspect-square h-auto w-full rounded-xl border bg-muted"
        fallback-class="rounded-none text-4xl font-semibold text-muted-foreground"
      />
      <div class="contents min-w-0 gap-3 @min-[21rem]:grid">
        <header class="grid min-w-0 gap-1">
          <GuildRecruitmentStatus :recruiting="guild.is_recruiting" />
          <h2
            :id="`guild-title-${guild.id}`"
            class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere @sm:text-2xl"
          >
            {{ guild.name }}
          </h2>
          <p v-if="showGameName && guild.game" class="text-sm text-muted-foreground wrap-anywhere">
            {{ guild.game.name }}
          </p>
        </header>

        <GuildFacts :guild="guild" class="col-span-full" />
      </div>
    </div>

    <footer class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5 @sm:px-4">
      <ul
        v-if="guild.tags?.length"
        aria-label="Теги гильдии"
        class="mr-auto flex min-w-0 flex-wrap gap-1.5 py-1"
      >
        <li v-for="tag in guild.tags" :key="tag.id" class="max-w-full">
          <Badge variant="outline" class="rounded-full bg-muted/40 px-2.5 font-normal wrap-anywhere">
            {{ tag.name }}
          </Badge>
        </li>
      </ul>
      <RouterLink
        :to="{ name: 'guild-info', params: { id: guild.id } }"
        class="reading-link inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
      >
        О гильдии
        <ArrowRight class="size-4" aria-hidden="true" />
      </RouterLink>
      <Button
        v-if="guild.is_recruiting"
        as-child
        variant="outline"
        size="sm"
        class="min-h-10 rounded-lg"
      >
        <RouterLink :to="{ name: 'guild-application-form', params: { id: guild.id } }">
          Подать заявку
        </RouterLink>
      </Button>
    </footer>
  </article>
</template>
