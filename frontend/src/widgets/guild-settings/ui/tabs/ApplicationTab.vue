<script setup lang="ts">
import { Pencil, Plus, Trash2 } from '@lucide/vue';
import GuildRecruitmentStatus from '@/entities/guild/GuildRecruitmentStatus.vue';
import { Button, Card, CardContent, Label } from '@/shared/ui';
import type { GuildApplicationFormFieldDto } from '@/shared/api/guildsApi';
import type { ApplicationFormFieldType } from '@/features/guild-settings';

defineProps<{
  applicationShortUrl: string;
  guildPageShortUrl: string;
  /** Текст над формой заявки на публичной странице. */
  descriptionText: string;
  descriptionSaving: boolean;
  fields: GuildApplicationFormFieldDto[];
  saving: boolean;
  isRecruiting: boolean;
  togglingRecruiting: boolean;
  isSelectOrMultiselect: (t: ApplicationFormFieldType) => boolean;
}>();

const emit = defineEmits<{
  (e: 'update:descriptionText', value: string): void;
  (e: 'saveDescription'): void;
  (e: 'add'): void;
  (e: 'edit', index: number): void;
  (e: 'requestDelete', field: GuildApplicationFormFieldDto): void;
  (e: 'toggleRecruiting'): void;
}>();
</script>

<template>
  <Card class="min-w-0 rounded-2xl shadow-none">
    <CardContent class="grid min-w-0 gap-6 p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="grid gap-1">
          <h2 class="text-lg font-semibold">Приём заявок</h2>
          <GuildRecruitmentStatus :recruiting="isRecruiting" />
        </div>
        <Button
          type="button"
          variant="outline"
          :disabled="togglingRecruiting"
          @click="emit('toggleRecruiting')"
        >
          {{ togglingRecruiting ? 'Сохранение…' : isRecruiting ? 'Закрыть набор в гильдию' : 'Открыть набор в гильдию' }}
        </Button>
      </div>

      <dl class="grid gap-3 rounded-lg border bg-muted/20 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt class="mb-1 text-muted-foreground">Ссылка на анкету</dt>
          <dd>
            <a :href="applicationShortUrl" target="_blank" rel="noopener noreferrer" class="reading-link wrap-anywhere">
              {{ applicationShortUrl }}
            </a>
          </dd>
        </div>
        <div>
          <dt class="mb-1 text-muted-foreground">Страница гильдии</dt>
          <dd>
            <a :href="guildPageShortUrl" target="_blank" rel="noopener noreferrer" class="reading-link wrap-anywhere">
              {{ guildPageShortUrl }}
            </a>
          </dd>
        </div>
      </dl>

      <div class="space-y-2 border-b border-border pb-6">
        <Label for="application-form-description">Описание</Label>
        <textarea
          id="application-form-description"
          :value="descriptionText"
          rows="5"
          class="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-base"
          placeholder="Опишите информацию, которую необходимо знать пользователю при вступлении в гильдию"
          :disabled="descriptionSaving"
          @input="emit('update:descriptionText', ($event.target as HTMLTextAreaElement).value)"
        />
        <div class="flex flex-wrap gap-2 pt-1">
          <Button type="button" :disabled="descriptionSaving" @click="emit('saveDescription')">
            {{ descriptionSaving ? 'Сохранение…' : 'Сохранить описание' }}
          </Button>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pb-1">
        <h3 class="font-semibold">
          Дополнительные поля
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          :disabled="saving"
          @click="emit('add')"
        >
          <Plus aria-hidden="true" />
          Добавить поле
        </Button>
      </div>

      <ul v-if="fields.length" class="space-y-2">
        <li
          v-for="(field, index) in fields"
          :key="field.id"
          class="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm"
        >
          <div class="min-w-0 flex-1">
            <span class="font-medium wrap-anywhere">
              {{ field.name }}
              <span v-if="field.required" aria-hidden="true">*</span>
            </span>
            <span
              v-if="isSelectOrMultiselect(field.type as ApplicationFormFieldType) && field.options?.length"
              class="ml-2 text-xs text-muted-foreground"
            >
              {{ field.type === 'select' ? 'Выбор' : 'Мультивыбор' }} ({{ field.options.length }})
            </span>
          </div>

          <div class="flex shrink-0 gap-1">
            <button
              type="button"
              class="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
              aria-label="Редактировать поле"
              :disabled="saving"
              @click="emit('edit', index)"
            >
              <Pencil class="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
              :aria-label="`Удалить поле «${field.name}»`"
              :disabled="saving"
              @click="emit('requestDelete', field)"
            >
              <Trash2 class="size-4" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">
        Дополнительных полей пока нет.
      </p>
    </CardContent>
  </Card>
</template>

