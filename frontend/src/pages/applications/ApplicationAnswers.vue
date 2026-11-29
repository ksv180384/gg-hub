<script setup lang="ts">
import { computed } from 'vue';
import { ClipboardList } from '@lucide/vue';
import type { GuildApplicationItem } from '@/shared/api/guildsApi';
import { Badge, Card, LightboxImage } from '@/shared/ui';
import { selectedAnswers, validScreenshot } from '@/pages/guilds/[id]/application-form/answers';

const props = defineProps<{ application: GuildApplicationItem }>();
const answers = computed(() => {
  const { form_data, form_field_labels, form_field_types } = props.application;
  const hasTypes = Object.keys(form_field_types ?? {}).length > 0;
  return Object.entries(form_data ?? {}).map(([id, value]) => {
    const text = String(value ?? '').trim();
    const type = form_field_types?.[id];
    const url = /^https?:\/\//i.test(text) ? text : null;
    const image = url && (type === 'screenshot' || (!type && (!hasTypes || validScreenshot(url))));
    const choices = type === 'multiselect' || (!type && text.startsWith('[')) ? selectedAnswers(text) : [];
    return {
      id,
      label: form_field_labels?.[id] || `Поле ${id}`,
      text: text === '[]' && type === 'multiselect' ? '' : text,
      url,
      image,
      choices,
    };
  });
});
</script>

<template>
  <Card v-if="answers.length" class="min-w-0 rounded-2xl px-5 py-5 shadow-none sm:px-7">
    <section aria-labelledby="application-answers-heading">
      <h2 id="application-answers-heading" class="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
        <ClipboardList class="size-5 text-muted-foreground" aria-hidden="true" />
        Ответы анкеты
      </h2>
      <dl class="mt-4 divide-y divide-border border-t">
        <div v-for="answer in answers" :key="answer.id" class="grid gap-2 py-4 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-6">
          <dt class="text-sm font-medium wrap-anywhere">{{ answer.label }}</dt>
          <dd class="min-w-0 text-sm leading-relaxed wrap-anywhere">
            <LightboxImage
              v-if="answer.image && answer.url"
              :src="answer.url"
              :alt="answer.label"
              :title="`Увеличить изображение «${answer.label}»`"
              button-class="block max-w-full overflow-hidden rounded-lg border focus-visible:outline-2 focus-visible:outline-ring"
              img-class="max-h-40 max-w-full object-contain"
            />
            <a v-else-if="answer.url" :href="answer.url" target="_blank" rel="noopener noreferrer" class="reading-link">
              {{ answer.url }}
            </a>
            <div v-else-if="answer.choices.length" class="flex flex-wrap gap-1.5">
              <Badge v-for="(choice, index) in answer.choices" :key="index" variant="outline" class="max-w-full whitespace-normal">
                {{ choice }}
              </Badge>
            </div>
            <span v-else class="whitespace-pre-line">{{ answer.text || '—' }}</span>
          </dd>
        </div>
      </dl>
    </section>
  </Card>
</template>
