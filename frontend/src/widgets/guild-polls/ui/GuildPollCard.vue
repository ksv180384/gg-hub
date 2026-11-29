<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import {
  CalendarDays, Check, ChevronDown, Clock3, Ellipsis, EyeOff, LockKeyhole,
  Pencil, RotateCcw, Trash2, UserRound, UsersRound,
} from '@lucide/vue';
import type { GuildPollItem } from '@/shared/api/guildsApi';
import { Button, Card, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Label, Select } from '@/shared/ui';

const props = defineProps<{
  poll: GuildPollItem;
  characters: { id: number; name: string }[];
  permissions: string[];
  dateFormat: Intl.DateTimeFormat;
  busy: boolean;
  error?: string;
}>();
const emit = defineEmits<{
  edit: [poll: GuildPollItem];
  close: [poll: GuildPollItem];
  reset: [poll: GuildPollItem];
  delete: [poll: GuildPollItem];
  vote: [poll: GuildPollItem, option: number | null, character: number];
  refresh: [poll: GuildPollItem];
}>();

const canEdit = computed(() => !props.poll.is_closed && props.permissions.includes('redaktirovat-gollosovanie'));
const canClose = computed(() => !props.poll.is_closed && props.permissions.includes('zakryvat-gollosovanie'));
const canReset = computed(() => props.permissions.includes('sbrasyvat-gollosovanie'));
const canDelete = computed(() => props.permissions.includes('udaliat-gollosovanie'));
const canVote = computed(() => !props.poll.is_closed && props.characters.length > 0);
const showVoters = ref(false);
const cardId = useId();
const hasVoters = computed(() => !props.poll.is_anonymous && props.poll.options.some(option => option.voters?.length));
const characterOptions = computed(() => props.characters.map(c => ({ value: String(c.id), label: c.name })));
const chosenCharacter = ref<number>();
const characterId = computed(() => {
  const id = chosenCharacter.value ?? props.poll.my_vote_character_id;
  return props.characters.find(c => c.id === id)?.id ?? props.characters[0]?.id;
});
const votesFormat = new Intl.PluralRules('ru');
function votes(count: number) {
  const form = votesFormat.select(count);
  return count + ' ' + (form === 'one' ? 'голос' : form === 'few' ? 'голоса' : 'голосов');
}
const options = computed(() => props.poll.options.map(option => ({
  ...option,
  percent: props.poll.total_votes ? Math.round(option.votes_count * 100 / props.poll.total_votes) : 0,
  selected: option.id === props.poll.my_vote_option_id,
})));

function choose(id: number) {
  if (!canVote.value || !characterId.value || props.busy) return;
  emit('vote', props.poll, id === props.poll.my_vote_option_id ? null : id, characterId.value);
}
</script>

<template>
  <article :aria-labelledby="'poll-question-' + cardId" class="min-w-0">
    <Card class="space-y-4 rounded-2xl p-4 shadow-none sm:space-y-5 sm:p-5">
      <header class="flex items-start justify-between gap-2">
        <div class="min-w-0 space-y-2">
          <slot name="guild" />
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-2 py-1"
              :class="poll.is_closed ? 'bg-muted text-muted-foreground' : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'"
            >
              <span class="size-1.5 rounded-full bg-current" aria-hidden="true" />
              {{ poll.is_closed ? 'Завершено' : 'Активно' }}
            </span>
            <span class="inline-flex items-center gap-1.5 text-muted-foreground">
              <component :is="poll.is_anonymous ? EyeOff : UsersRound" class="size-3.5" aria-hidden="true" />
              {{ poll.is_anonymous ? 'Анонимное' : 'Поимённое' }}
            </span>
          </div>
          <h2 :id="'poll-question-' + cardId" class="text-lg leading-snug font-semibold tracking-tight wrap-anywhere sm:text-xl">
            {{ poll.title }}
          </h2>
          <p v-if="poll.description" class="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground wrap-anywhere">
            {{ poll.description }}
          </p>
        </div>
        <DropdownMenu v-if="canEdit || canClose || canReset || canDelete">
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="icon" :aria-label="'Действия с голосованием «' + poll.title + '»'">
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="reading-theme min-w-44">
            <DropdownMenuItem v-if="canEdit" class="gap-2" @select="emit('edit', poll)">
              <Pencil class="size-4" aria-hidden="true" />
              Редактировать
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canClose" class="gap-2" @select="emit('close', poll)">
              <LockKeyhole class="size-4" aria-hidden="true" />
              Закрыть голосование
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canReset" class="gap-2" @select="emit('reset', poll)">
              <RotateCcw class="size-4" aria-hidden="true" />
              Сбросить голоса
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canDelete" class="gap-2 text-destructive" @select="emit('delete', poll)">
              <Trash2 class="size-4" aria-hidden="true" />
              Удалить
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div v-if="canVote" class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <template v-if="characters.length > 1">
          <Label :for="'vote-character-' + cardId">Голосовать от имени</Label>
          <Select
            :id="'vote-character-' + cardId"
            :model-value="String(characterId)"
            :options="characterOptions"
            :disabled="busy"
            trigger-class="min-h-11 w-fit max-w-full gap-3 text-sm"
            content-class="reading-theme"
            @update:model-value="chosenCharacter = Number($event)"
          />
        </template>
        <span v-else class="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <UserRound class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="wrap-anywhere">Голосовать от имени {{ characters[0]?.name }}</span>
        </span>
        <Button
          v-if="poll.my_vote_option_id != null"
          size="sm"
          variant="ghost"
          class="sm:ml-auto"
          :disabled="busy"
          @click="choose(poll.my_vote_option_id)"
        >
          Отозвать голос
        </Button>
      </div>
      <ul class="space-y-2" aria-label="Варианты ответа" :aria-busy="busy">
        <li v-for="option in options" :key="option.id">
          <component
            :is="canVote ? 'button' : 'div'"
            :type="canVote ? 'button' : undefined"
            :disabled="canVote && busy"
            :aria-pressed="canVote ? option.selected : undefined"
            :class="[
              'relative flex min-h-11 w-full items-center gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left sm:gap-3',
              option.selected ? 'border-primary/50' : 'border-border',
              canVote && 'cursor-pointer hover:border-primary/40 focus-visible:outline-ring disabled:cursor-wait',
            ]"
            @click="choose(option.id)"
          >
            <span
              aria-hidden="true"
              class="pointer-events-none absolute inset-y-0 left-0 motion-safe:transition-[width]"
              :class="option.selected ? 'bg-primary/10' : 'bg-muted/60'"
              :style="{ width: option.percent + '%' }"
            />
            <span
              v-if="canVote || option.selected"
              aria-hidden="true"
              class="relative grid size-4 shrink-0 place-items-center rounded-full border"
              :class="option.selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/55'"
            >
              <Check v-if="option.selected" class="size-3" />
            </span>
            <span class="relative min-w-0 flex-1 text-sm font-medium wrap-anywhere">
              {{ option.text }}
              <span v-if="option.selected" class="sr-only"> — ваш голос</span>
            </span>
            <span class="relative shrink-0 text-right text-xs tabular-nums">
              <span class="block text-sm font-semibold">{{ option.percent }}%</span>
              <span class="text-muted-foreground">{{ votes(option.votes_count) }}</span>
            </span>
          </component>
          <p
            v-if="hasVoters && showVoters && option.voters?.length"
            class="px-3 pt-1.5 pb-1 text-xs leading-relaxed text-muted-foreground wrap-anywhere"
          >
            {{ option.voters.map(voter => voter.name).join(', ') }}
          </p>
        </li>
      </ul>

      <div v-if="error" class="flex flex-wrap items-center gap-2 text-sm text-destructive">
        <p role="alert">{{ error }}</p>
        <Button variant="outline" size="sm" :disabled="busy" @click="emit('refresh', poll)">Обновить</Button>
      </div>
      <footer class="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span class="font-semibold text-foreground">Всего голосов · {{ poll.total_votes }}</span>
          <span v-if="poll.created_at" class="inline-flex items-center gap-1.5">
            <CalendarDays class="size-3.5" aria-hidden="true" />
            Создано <time :datetime="poll.created_at">{{ dateFormat.format(new Date(poll.created_at)) }}</time>
          </span>
          <span class="inline-flex flex-wrap items-center gap-1.5">
            <Clock3 class="size-3.5" aria-hidden="true" />
            <template v-if="poll.ends_at">До <time :datetime="poll.ends_at">{{ dateFormat.format(new Date(poll.ends_at)) }}</time></template>
            <template v-else>Без срока</template>
          </span>
        </div>
        <Button v-if="hasVoters" size="sm" variant="ghost" :aria-expanded="showVoters" @click="showVoters = !showVoters">
          Участники
          <ChevronDown :class="{ 'rotate-180': showVoters }" aria-hidden="true" />
        </Button>
      </footer>
    </Card>
  </article>
</template>
