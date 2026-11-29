<script setup lang="ts">
import { ref } from 'vue';
import { ArrowUpRight, ImagePlus, Pencil, Trash2 } from '@lucide/vue';
import type { Guild } from '@/shared/api/guildsApi';
import {
  Avatar,
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { guildInitials } from '@/entities/guild/guildInitials';
import GuildFacts from '@/entities/guild/GuildFacts.vue';
import GuildRecruitmentStatus from '@/entities/guild/GuildRecruitmentStatus.vue';

defineProps<{
  guild: Guild;
  canEdit: boolean;
  saving: boolean;
  acceptImages: string;
  dragOver: boolean;
  logoDisplayUrl: string | null;
}>();

const emit = defineEmits<{
  logoChange: [event: Event];
  logoDragOver: [event: DragEvent];
  logoDragLeave: [];
  logoDrop: [event: DragEvent];
  removeLogo: [];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
</script>

<template>
  <Card class="@container grid gap-5 rounded-2xl p-5 shadow-none sm:p-6">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div class="flex min-w-0 flex-1 items-center gap-4">
        <div
          class="group relative size-16 shrink-0 rounded-2xl sm:size-20"
          :class="{ 'ring-2 ring-ring': dragOver }"
          @dragover.prevent="canEdit && !saving && emit('logoDragOver', $event)"
          @dragleave="emit('logoDragLeave')"
          @drop.prevent="canEdit && !saving && emit('logoDrop', $event)"
        >
          <Avatar
            :src="logoDisplayUrl || undefined"
            alt="Логотип гильдии"
            :fallback="guildInitials(guild.name)"
            class="h-full w-full rounded-2xl border bg-muted/30"
            image-class="object-contain p-1.5"
            fallback-class="rounded-none bg-linear-to-br from-muted/20 to-muted text-2xl font-semibold tracking-tight"
          />
          <template v-if="canEdit">
            <DropdownMenu v-if="logoDisplayUrl">
              <DropdownMenuTrigger
                class="logo-trigger"
                :disabled="saving"
                aria-label="Изменить логотип гильдии"
                title="Изменить логотип гильдии"
              />
              <DropdownMenuContent align="start" :side-offset="8" class="reading-theme">
                <DropdownMenuItem class="gap-2" :disabled="saving" @select="fileInput?.click()">
                  <ImagePlus class="size-4" aria-hidden="true" />
                  Заменить логотип
                </DropdownMenuItem>
                <DropdownMenuItem
                  class="gap-2 text-destructive focus:text-destructive"
                  :disabled="saving"
                  @select="emit('removeLogo')"
                >
                  <Trash2 class="size-4" aria-hidden="true" />
                  Удалить логотип
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              v-else
              type="button"
              class="logo-trigger"
              :disabled="saving"
              aria-label="Загрузить логотип гильдии"
              title="Загрузить логотип гильдии"
              @click="fileInput?.click()"
            />
            <span
              aria-hidden="true"
              class="pointer-events-none absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border bg-card text-muted-foreground shadow-sm group-hover:text-foreground group-focus-within:text-foreground"
            >
              <Pencil v-if="logoDisplayUrl" class="size-3.5" />
              <ImagePlus v-else class="size-3.5" />
            </span>
            <input
              ref="fileInput"
              type="file"
              :accept="acceptImages"
              class="hidden"
              @change="emit('logoChange', $event)"
            >
          </template>
        </div>
        <div class="min-w-0">
          <h2 class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere">{{ guild.name }}</h2>
          <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <GuildRecruitmentStatus :recruiting="guild.is_recruiting" />
            <ul v-if="guild.tags?.length" aria-label="Теги гильдии" class="flex min-w-0 flex-wrap gap-1.5">
              <li v-for="tag in guild.tags" :key="tag.id" class="min-w-0">
                <Badge variant="outline" class="max-w-full rounded-full wrap-anywhere">{{ tag.name }}</Badge>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <Button
        as-child
        variant="outline"
        size="sm"
        class="size-10 rounded-lg p-0 @min-[30rem]:h-8 @min-[30rem]:w-auto @min-[30rem]:px-3"
      >
        <RouterLink :to="{ name: 'guild-info', params: { id: guild.id } }" title="Страница гильдии">
          <span class="sr-only @min-[30rem]:not-sr-only">Страница гильдии</span>
          <ArrowUpRight aria-hidden="true" />
        </RouterLink>
      </Button>
    </div>
    <GuildFacts :guild="guild" class="border-t pt-4 @min-[30rem]:grid-cols-4" />
  </Card>
</template>

<style scoped>
.logo-trigger {
  position: absolute;
  inset: 0;
  cursor: pointer;
  border-radius: inherit;
}

.logo-trigger:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
</style>

