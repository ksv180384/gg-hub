<script setup lang="ts">
import { computed, ref } from 'vue';
import { Check, Plus, X } from '@lucide/vue';
import { CheckboxIndicator, CheckboxRoot } from 'radix-vue';
import { fromDatetimeLocal, toDatetimeLocal } from '@/entities/guild-calendar';
import { guildsApi, type Guild, type GuildPollItem } from '@/shared/api/guildsApi';
import { Button, Input, Label, Select, Spinner } from '@/shared/ui';
import TitledModal from '@/shared/ui/modal/TitledModal.vue';

const props = defineProps<{
  guild: Guild;
  poll?: GuildPollItem;
}>();
const emit = defineEmits<{
  close: [];
  saved: [poll: GuildPollItem];
}>();

const title = ref(props.poll?.title ?? '');
const description = ref(props.poll?.description ?? '');
const anonymous = ref(props.poll?.is_anonymous ?? true);
const initialDeadline = props.poll?.ends_at ? toDatetimeLocal(props.poll.ends_at) : '';
const deadline = ref(initialDeadline);
const options = ref(props.poll?.options.map(option => option.text) ?? ['', '']);
const characters = props.guild.my_characters ?? [];
const author = ref(characters.length === 1 ? String(characters[0]!.id) : 'none');
const authors = [
  { value: 'none', label: 'Не указывать' },
  ...characters.map(character => ({ value: String(character.id), label: character.name })),
];
const saving = ref(false);
const error = ref('');
const hasVotes = computed(() => (props.poll?.total_votes ?? 0) > 0);

async function submit() {
  if (saving.value) return;
  error.value = '';
  const answers = options.value.map(value => value.trim()).filter(Boolean);
  if (!title.value.trim()) {
    error.value = 'Укажите вопрос голосования.';
    return;
  }
  if (answers.length < 2) {
    error.value = 'Добавьте минимум два варианта ответа.';
    return;
  }
  const endsAt = deadline.value === initialDeadline
    ? props.poll?.ends_at ?? null
    : fromDatetimeLocal(deadline.value) || null;
  if (endsAt && Date.parse(endsAt) <= Date.now()) {
    error.value = 'Выберите дату окончания в будущем.';
    return;
  }
  const fields = {
    title: title.value.trim(),
    description: description.value.trim() || null,
    is_anonymous: props.poll?.is_anonymous || anonymous.value,
    ends_at: endsAt,
    options: answers,
  };
  saving.value = true;
  try {
    const result = props.poll
      ? await guildsApi.updateGuildPoll(props.guild.id, props.poll.id, fields)
      : await guildsApi.createGuildPoll(props.guild.id, {
          ...fields,
          created_by_character_id: author.value === 'none' ? null : Number(author.value),
        });
    emit('saved', result);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось сохранить голосование.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <TitledModal
    open
    :title="poll ? 'Редактировать голосование' : 'Новое голосование'"
    :subtitle="guild.name"
    :busy="saving"
    @close="emit('close')"
  >
    <form id="guild-poll-editor" class="grid min-w-0 gap-5" @submit.prevent="submit">
      <div class="grid gap-2">
        <Label for="poll-title">Вопрос голосования</Label>
        <Input id="poll-title" v-model="title" aria-required="true" maxlength="255" placeholder="О чём хотите спросить?" />
      </div>
      <div class="grid gap-2">
        <Label for="poll-description">Описание</Label>
        <textarea
          id="poll-description"
          v-model="description"
          rows="2"
          maxlength="5000"
          class="w-full resize-y rounded-md border bg-muted/25 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-ring"
          placeholder="Уточните детали, если нужно"
        />
      </div>
      <fieldset class="min-w-0 space-y-2">
        <legend class="mb-2 text-sm font-medium">Варианты ответа</legend>
        <div v-for="(_, index) in options" :key="index" class="flex items-center gap-2">
          <Input
            v-model="options[index]"
            :aria-label="'Вариант ' + (index + 1)"
            :placeholder="'Вариант ' + (index + 1)"
            maxlength="255"
            class="min-w-0 flex-1"
          />
          <Button
            v-if="options.length > 2"
            variant="ghost"
            size="icon"
            :aria-label="'Удалить вариант ' + (index + 1)"
            @click="options.splice(index, 1)"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <Button v-if="options.length < 20" variant="outline" size="sm" @click="options.push('')">
          <Plus aria-hidden="true" />
          Добавить вариант
        </Button>
      </fieldset>
      <div class="grid min-w-0 gap-4 border-t pt-4" :class="{ 'sm:grid-cols-2': !poll && characters.length > 1 }">
        <div class="grid min-w-0 content-start gap-2">
          <Label for="poll-deadline">Дата и время окончания</Label>
          <Input id="poll-deadline" v-model="deadline" type="datetime-local" class="min-w-0 dark:[color-scheme:dark]" />
          <p class="text-xs text-muted-foreground">Оставьте пустым для голосования без срока.</p>
        </div>
        <div v-if="!poll && characters.length > 1" class="grid min-w-0 content-start gap-2">
          <Label for="poll-author">От имени персонажа</Label>
          <Select id="poll-author" v-model="author" :options="authors" />
        </div>
      </div>
      <div class="flex items-start gap-3 rounded-xl border bg-muted/25 p-3">
        <CheckboxRoot
          id="poll-anonymous"
          v-model:checked="anonymous"
          :disabled="poll?.is_anonymous"
          aria-describedby="poll-privacy-hint"
          class="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-input data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground disabled:opacity-60"
        >
          <CheckboxIndicator><Check class="size-4" aria-hidden="true" /></CheckboxIndicator>
        </CheckboxRoot>
        <div class="space-y-1">
          <Label for="poll-anonymous">Анонимное голосование</Label>
          <p id="poll-privacy-hint" class="text-xs leading-relaxed text-muted-foreground">
            {{ poll?.is_anonymous ? 'Анонимность этого опроса сохраняется после редактирования.' : 'В поимённом опросе участники видят, кто выбрал каждый вариант.' }}
          </p>
        </div>
      </div>
      <p v-if="poll" class="text-sm text-muted-foreground">При сохранении опроса ранее поданные голоса сбрасываются.</p>
    </form>
    <template #footer>
      <p v-if="error" role="alert" class="w-full text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" :disabled="saving" @click="emit('close')">Отмена</Button>
      <Button type="submit" form="guild-poll-editor" :disabled="saving">
        <Spinner v-if="saving" />
        {{ saving ? 'Сохранение…' : hasVotes ? 'Сохранить и сбросить голоса' : poll ? 'Сохранить' : 'Создать' }}
      </Button>
    </template>
  </TitledModal>
</template>
