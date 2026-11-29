<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { Reply, Send, X } from '@lucide/vue';
import type { CommentCharacter } from './types';
import { Avatar, Button, Label, Select, Spinner } from '@/shared/ui';

const props = defineProps<{
  characters: CommentCharacter[];
  character: CommentCharacter;
  replyTo: string | null;
  busy: boolean;
  error: string | null;
  standalone?: boolean;
}>();
const body = defineModel<string>({ required: true });
const emit = defineEmits<{
  select: [id: number];
  cancelReply: [];
  submit: [];
}>();
const input = ref<HTMLTextAreaElement | null>(null);
const selectId = useId();
const options = computed(() => props.characters.map(character => ({
  value: String(character.id),
  label: character.name,
})));

function focus() {
  input.value?.focus();
}
defineExpose({ focus });
</script>

<template>
  <form
    aria-label="Новый комментарий"
    class="grid min-w-0 gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4"
    @submit.prevent="emit('submit')"
  >
    <div class="flex min-w-0 items-center gap-2.5">
      <Avatar
        :src="character.avatar_url || undefined"
        :fallback="character.name.slice(0, 2).toUpperCase()"
        aria-hidden="true"
        class="size-10 rounded-full border"
        fallback-class="bg-card text-xs font-semibold text-muted-foreground"
      />
      <div class="grid min-w-0 gap-0.5">
        <Label v-if="characters.length > 1" :for="selectId" class="text-xs text-muted-foreground">
          От имени персонажа
        </Label>
        <span v-else class="text-xs text-muted-foreground">От имени персонажа</span>
        <Select
          v-if="characters.length > 1"
          :id="selectId"
          :model-value="String(character.id)"
          :options="options"
          :disabled="busy"
          trigger-class="h-8 w-fit min-w-24 max-w-full gap-1 rounded-md bg-card px-2 py-1 font-semibold"
          :content-class="standalone ? 'reading-theme' : undefined"
          @update:model-value="emit('select', Number($event))"
        />
        <strong v-else class="text-sm wrap-anywhere">{{ character.name }}</strong>
      </div>
    </div>

    <div v-if="replyTo" class="flex min-w-0 items-center gap-2 border-l-2 border-ring pl-2.5 text-sm">
      <Reply class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="min-w-0 wrap-anywhere">Ответ для <strong>{{ replyTo }}</strong></span>
      <Button
        variant="ghost"
        size="icon"
        class="ml-auto shrink-0"
        aria-label="Отменить ответ"
        :disabled="busy"
        @click="emit('cancelReply')"
      >
        <X aria-hidden="true" />
      </Button>
    </div>

    <div class="overflow-hidden rounded-lg border bg-card focus-within:border-ring">
      <textarea
        ref="input"
        v-model="body"
        aria-label="Текст комментария"
        :placeholder="replyTo ? 'Напишите ответ…' : 'Напишите комментарий…'"
        :readonly="busy"
        rows="2"
        class="block min-h-15 w-full resize-y bg-transparent px-3 pt-2.5 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
      />
      <div class="flex flex-wrap items-center justify-end gap-2 px-2 pb-2">
        <p v-if="error" role="alert" class="mr-auto text-sm text-destructive">{{ error }}</p>
        <Button type="submit" size="sm" class="min-h-9 rounded-lg px-3" :disabled="!body.trim() || busy">
          <Spinner v-if="busy" class="size-3.5" />
          <Send v-else class="size-3.5" aria-hidden="true" />
          {{ busy ? 'Отправка…' : 'Отправить' }}
        </Button>
      </div>
    </div>
  </form>
</template>
