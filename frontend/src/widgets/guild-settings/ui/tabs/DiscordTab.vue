<script setup lang="ts">
import { ChevronDown, Info } from '@lucide/vue';
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'radix-vue';
import ImagePreviewDialog from '@/shared/ui/lightbox-image/ImagePreviewDialog.vue';
import { computed, ref } from 'vue';
import { Button, Card, CardContent, Input, Label, Spinner } from '@/shared/ui';
import {
  DISCORD_NOTIFICATION_LABELS,
  isValidDiscordWebhookUrl,
  type DiscordNotificationKey,
} from '@/features/guild-settings';

const props = defineProps<{
  webhookUrl: string;
  webhookError: string | null;
  notifications: Record<DiscordNotificationKey, boolean>;
  saving: boolean;
  /** Какая галочка сейчас уходит на сервер (остальные заблокированы). */
  savingNotificationKey: DiscordNotificationKey | null;
}>();

const emit = defineEmits<{
  (e: 'update:webhookUrl', value: string): void;
  (e: 'save'): void;
  (e: 'notificationChange', key: DiscordNotificationKey, value: boolean): void;
}>();

const failedImages = ref<Record<string, boolean>>({});
function onImageError(src: string) {
  failedImages.value = { ...failedImages.value, [src]: true };
}

const INSTRUCTION_STEPS: { src: string; alt: string; text: string }[] = [
  {
    src: '/assets/images/discord_1.jpg',
    alt: 'Шаг 1: открыть настройки канала',
    text: 'Зайдите в настройки канала.',
  },
  {
    src: '/assets/images/discord_2.jpg',
    alt: 'Шаг 2: открыть «Интеграции»',
    text: 'Выберите пункт «Интеграция», потом «Посмотреть вебхуки».',
  },
  {
    src: '/assets/images/discord_3.jpg',
    alt: 'Шаг 3: создать новый вебхук',
    text: 'Создайте новый вебхук.',
  },
  {
    src: '/assets/images/discord_4.jpg',
    alt: 'Шаг 4: настроить вебхук',
    text: 'Выберите аватар вебхуку, задайте название, канал в котором хотите получать оповещения.',
  },
  {
    src: '/assets/images/discord_5.jpg',
    alt: 'Шаг 5: скопировать URL',
    text: 'Скопируйте URL вебхука и добавьте его на сайт и сохраните. Выберите оповещения, которые хотите получать с сайта.',
  },
];

/** Текущая клиентская валидация URL (строгая проверка только на непустом значении). */
const isUrlValid = computed(() => {
  const url = props.webhookUrl.trim();
  return url === '' || isValidDiscordWebhookUrl(url);
});

const lightboxSrc = ref<string | null>(null);
const lightboxAlt = ref('');
function openLightbox(src: string, alt: string) {
  lightboxSrc.value = src;
  lightboxAlt.value = alt;
}
function closeLightbox() {
  lightboxSrc.value = null;
  lightboxAlt.value = '';
}

const notificationCheckboxesDisabled = computed(
  () => props.webhookUrl.trim() === '' || props.savingNotificationKey !== null
);

const eventStartingHint =
  'Чтобы отключить уведомление для одного события, откройте его в календаре гильдии и снимите флажок «Отправлять оповещение в Discord».';

const instructionOpen = ref(false);
function toggleInstruction() {
  instructionOpen.value = !instructionOpen.value;
}
</script>

<template>
  <!-- Один корень: у компонента с несколькими корнями v-show родителя не применяется ко всем узлам,
       из‑за этого вкладка Discord была видна на всех вкладках (Card + Teleport). -->
  <div class="min-w-0">
    <Card class="@container min-w-0 rounded-2xl shadow-none">
      <CardContent class="grid min-w-0 gap-6 p-5 sm:p-6">
        <div class="space-y-3">
          <h2 class="text-lg font-semibold">Оповещения Discord</h2>

          <div class="space-y-2">
            <Button
              id="discord-instruction-toggle"
              variant="outline"
              size="sm"
              :aria-expanded="instructionOpen"
              aria-controls="discord-instruction-panel"
              @click="toggleInstruction"
            >
              Как подключить вебхук?
              <ChevronDown :class="{ 'rotate-180': instructionOpen }" aria-hidden="true" />
            </Button>

            <div
              class="grid transition-[grid-template-rows] duration-300 ease-in-out motion-reduce:transition-none"
              :class="instructionOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
            >
              <div class="min-h-0 overflow-hidden">
                <div
                  id="discord-instruction-panel"
                  role="region"
                  aria-labelledby="discord-instruction-toggle"
                  :aria-hidden="!instructionOpen"
                  :inert="!instructionOpen"
                >
                  <p class="mb-4 text-sm text-foreground">
                    Вебхук отправляет уведомления гильдии в выбранный канал Discord.
                  </p>
                  <h3 class="mb-3 text-sm font-medium text-foreground underline decoration-border underline-offset-2">
                    Как настроить вебхук в Discord
                  </h3>
                  <ol class="list-decimal space-y-4 pl-5 text-sm text-foreground">
                    <li v-for="step in INSTRUCTION_STEPS" :key="step.src" class="space-y-2">
                      <p>{{ step.text }}</p>
                      <button
                        type="button"
                        class="group block w-full max-w-md overflow-hidden rounded-md border border-border bg-muted/30 transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        :aria-label="failedImages[step.src] ? `Изображение ещё не добавлено: ${step.alt}` : `Открыть в полном размере: ${step.alt}`"
                        :disabled="failedImages[step.src]"
                        @click="!failedImages[step.src] && openLightbox(step.src, step.alt)"
                      >
                        <img
                          v-if="!failedImages[step.src]"
                          :src="step.src"
                          :alt="step.alt"
                          loading="lazy"
                          class="block h-auto w-full select-none object-contain transition-transform group-hover:scale-[1.01]"
                          @error="onImageError(step.src)"
                        >
                        <div
                          v-else
                          class="flex h-32 items-center justify-center px-3 text-center text-xs text-muted-foreground"
                          aria-hidden="true"
                        >
                          Изображение появится позже
                        </div>
                      </button>
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-6 @min-[38rem]:grid-cols-2 @min-[38rem]:gap-8">
          <div class="min-w-0 space-y-3">
              <div class="space-y-2">
                <Label for="discord-webhook-url">URL вебхука Discord</Label>
                <Input
                  id="discord-webhook-url"
                  type="url"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="https://discord.com/api/webhooks/..."
                  class="h-11 w-full rounded-lg font-mono text-xs sm:text-sm"
                  :model-value="webhookUrl"
                  :aria-invalid="!isUrlValid || webhookError !== null"
                  @update:model-value="emit('update:webhookUrl', String($event))"
                />
                <p v-if="webhookError" class="text-sm text-destructive">{{ webhookError }}</p>
                <p v-else-if="!isUrlValid" class="text-sm text-destructive">
                  Укажите корректный URL Discord-вебхука вида https://discord.com/api/webhooks/&lt;id&gt;/&lt;token&gt;.
                </p>
                <p v-else class="text-xs text-muted-foreground">
                  Чтобы отключить оповещения — очистите поле и нажмите «Сохранить».
                </p>
              </div>

              <div class="flex flex-wrap gap-2">
                <Button :disabled="saving || !isUrlValid" @click="emit('save')">
                  {{ saving ? 'Сохранение…' : 'Сохранить' }}
                </Button>
              </div>
          </div>

          <div class="min-w-0 space-y-3">
              <h3 class="text-sm font-medium text-foreground">Оповещения</h3>
              <p class="text-xs text-muted-foreground">
                Отметьте события, о которых вы хотите получать оповещения в Discord.
              </p>

              <ul class="space-y-2">
                <li
                  v-for="item in DISCORD_NOTIFICATION_LABELS"
                  :key="item.key"
                  class="flex items-start gap-2"
                >
                  <span
                    class="mt-1 flex h-4 w-4 shrink-0 items-center justify-center"
                    :aria-busy="savingNotificationKey === item.key"
                  >
                    <Spinner
                      v-if="savingNotificationKey === item.key"
                      class="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      v-else
                      :id="`discord-notif-${item.key}`"
                      type="checkbox"
                      class="h-4 w-4 rounded border-input"
                      :checked="notifications[item.key]"
                      :disabled="notificationCheckboxesDisabled"
                      @change="
                        emit(
                          'notificationChange',
                          item.key,
                          ($event.target as HTMLInputElement).checked
                        )
                      "
                    >
                  </span>
                  <div class="min-w-0 text-sm leading-snug">
                    <Label
                      :for="savingNotificationKey === item.key ? undefined : `discord-notif-${item.key}`"
                      class="cursor-pointer font-normal leading-snug"
                      :class="{ 'opacity-60 pointer-events-none': notificationCheckboxesDisabled }"
                    >
                      {{ item.label }}
                    </Label>
                    <PopoverRoot v-if="item.key === 'discord_notify_event_starting'">
                      <PopoverTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon"
                          class="ms-1 size-6 rounded-full align-middle"
                          aria-label="Подсказка об уведомлении перед событием"
                          :title="eventStartingHint"
                        >
                          <Info aria-hidden="true" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverPortal>
                        <PopoverContent
                          side="top"
                          :side-offset="6"
                          :collision-padding="12"
                          aria-label="Уведомление перед событием"
                          class="reading-theme z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border bg-popover p-3 text-sm leading-relaxed shadow-lg"
                        >
                          {{ eventStartingHint }}
                        </PopoverContent>
                      </PopoverPortal>
                    </PopoverRoot>
                  </div>
                </li>
              </ul>

              <p v-if="webhookUrl.trim() === ''" class="text-xs text-muted-foreground">
                Чтобы включить оповещения, укажите URL вебхука и нажмите «Сохранить» — после этого галочки сохраняются сразу при изменении.
              </p>
          </div>
        </div>
      </CardContent>
    </Card>

    <ImagePreviewDialog
      :src="lightboxSrc"
      :alt="lightboxAlt"
      @close="closeLightbox"
     />
  </div>
</template>
